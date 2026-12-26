"""Virtual pointer and keyboard built on uinput, with paste for text."""

import asyncio
import logging
import math
import string
import time
from collections.abc import Awaitable, Callable
from contextlib import asynccontextmanager, suppress

from evdev import AbsInfo, UInput, ecodes

from .apps import App, launch
from .monitors import Monitors, OffScreen
from .windows import NotSent, Unknown, Windows

log = logging.getLogger(__name__)

_DRAG_STEPS = 20
_PAUSE = 0.05
_STEP_PAUSE = 0.01
_WHEEL_PAUSE = 0.02
_ABS_MAX = 65535
# Seconds on the way to a target, so that the user can follow the pointer: a little more
# for a longer way, up to the most, which is for the screen's whole width.
_GLIDE, _GLIDE_MOST = 0.25, 0.35
_APPEAR, _APPEAR_STEP = 8.0, 0.2  # seconds for a started application to show a window
# Of the axes: with several monitors, how far from its edges the pointer stays. On the very
# edge COSMIC may count it to the next one, or to none.
_RIM = 128
# The way to the next monitor. libinput may make the steps longer or shorter, so each is
# followed by a look at where the pointer is.
_PUSH, _PUSHES, _PUSH_PAUSE = 40, 25, 0.02
_CROSSINGS = 4  # monitors on the way, and tries
_WL_COPY = ("wl-copy", "--type", "text/plain;charset=utf-8")
_BUTTONS = {"left": ecodes.BTN_LEFT, "right": ecodes.BTN_RIGHT, "middle": ecodes.BTN_MIDDLE}


def _key_names() -> dict[str, int]:
    keys = {c: getattr(ecodes, f"KEY_{c.upper()}") for c in string.ascii_lowercase + string.digits}
    keys |= {f"f{n}": getattr(ecodes, f"KEY_F{n}") for n in range(1, 13)}
    # Guard matches names, not codes: every alias of a key that can be part of
    # a blocked combination must be one Guard.check_keys also recognises.
    # Power, sleep, suspend and SysRq have no name here because they are
    # always blocked.
    aliases = {
        "LEFTCTRL": ("ctrl", "control", "ctl", "leftctrl", "lctrl"),
        "RIGHTCTRL": ("rightctrl", "rctrl"),
        "LEFTALT": ("alt", "leftalt", "lalt"),
        "RIGHTALT": ("rightalt", "ralt", "altgr"),
        "LEFTSHIFT": ("shift", "leftshift"),
        "RIGHTSHIFT": ("rightshift",),
        "LEFTMETA": ("meta", "super", "win", "leftmeta"),
        "RIGHTMETA": ("rightmeta",),
        "DELETE": ("delete", "del"),
        "KPDOT": ("kpdot", "kpdecimal", "kpdelete"),
        "BACKSPACE": ("backspace",),
        # The PrintScreen key shares its code with SysRq.
        "SYSRQ": ("printscreen", "print", "prtsc"),
        "ENTER": ("enter", "return"),
        "ESC": ("esc", "escape"),
        "TAB": ("tab",),
        "SPACE": ("space",),
        "CAPSLOCK": ("capslock",),
        "INSERT": ("insert",),
        "HOME": ("home",),
        "END": ("end",),
        "PAGEUP": ("pageup",),
        "PAGEDOWN": ("pagedown",),
        "UP": ("up",),
        "DOWN": ("down",),
        "LEFT": ("left",),
        "RIGHT": ("right",),
        "COMPOSE": ("menu",),
        "MINUS": ("minus", "-"),
        "EQUAL": ("equal", "="),
        "LEFTBRACE": ("[",),
        "RIGHTBRACE": ("]",),
        "BACKSLASH": ("\\",),
        "SEMICOLON": (";",),
        "APOSTROPHE": ("'",),
        "GRAVE": ("`",),
        "COMMA": (",",),
        "DOT": (".",),
        "SLASH": ("/",),
    }
    for code, spellings in aliases.items():
        keys |= dict.fromkeys(spellings, getattr(ecodes, f"KEY_{code}"))
    return keys


KEY_NAMES = _key_names()
MODIFIERS = {
    getattr(ecodes, f"KEY_{side}{name}")
    for side in ("LEFT", "RIGHT")
    for name in ("CTRL", "SHIFT", "ALT", "META")
}


class Aborted(Exception):
    """The action was stopped before it finished."""


def to_abs(v: int) -> int:
    return round(v * _ABS_MAX / 1000)


def key_code(name: str) -> int:
    """Return the code for one key name, matched exactly apart from case."""
    code = KEY_NAMES.get(name.casefold()) if isinstance(name, str) else None
    if code is None:
        raise ValueError(f"unknown key: {name!r}")
    return code


def _never() -> bool:
    return False


async def _allow() -> None:
    pass


async def _launch_nothing(_command: tuple[str, ...]) -> None:
    raise RuntimeError("not opened: applications cannot be started here")


class Desktop:
    """Mouse and keyboard actions, one at a time, never leaving keys held."""

    def __init__(
        self,
        pointer,
        keyboard,
        clipboard: Callable[[str], Awaitable[None]],
        sleep=asyncio.sleep,
        wheel=None,
        windows: Windows | None = None,
        launch: Callable[[tuple[str, ...]], Awaitable[None]] = _launch_nothing,
        monitors: Monitors | None = None,
    ):
        self.pointer = pointer
        self.keyboard = keyboard
        self.wheel = pointer if wheel is None else wheel
        self.clipboard = clipboard
        self.sleep = sleep
        self.launch = launch
        self.windows = windows or Windows(None)
        self.monitors = monitors or Monitors(None)
        self._held: list[tuple[object, int]] = []
        self._position: tuple[int, int] | None = None  # the pointer's axes
        # Where the next glide starts: not always where the pointer is, as Wayland does not
        # tell and the user has a mouse too. None: go straight to the target.
        self._start: tuple[int, int] | None = None
        # Overlapping calls could otherwise build a blocked key combination.
        self._lock = asyncio.Lock()

    async def move(self, x: int, y: int, abort=_never) -> None:
        async with self._action(abort):
            await self._aim(x, y, abort)

    async def click(
        self, x: int, y: int, button: str = "left", count: int = 1, abort=_never
    ) -> None:
        code = _BUTTONS[button]
        async with self._action(abort):
            goal = await self._aim(x, y, abort)
            for n in range(count):
                if n:
                    await self._pause(abort)
                    try:
                        await self._stay_on(goal, abort)
                    except OffScreen:
                        raise RuntimeError(
                            "only the first of the two clicks was sent: the pointer left the "
                            "screen that you see; look at the screen"
                        ) from None
                self._down(self.pointer, code)
                await self._pause(abort)
                self._up(self.pointer, code)

    async def drag(self, x1: int, y1: int, x2: int, y2: int, abort=_never) -> None:
        async with self._action(abort):
            goal = await self._aim(x1, y1, abort)
            self._down(self.pointer, ecodes.BTN_LEFT)
            await self._pause(abort)
            for step in range(1, _DRAG_STEPS + 1):
                t = step / _DRAG_STEPS
                await self._move(
                    round(x1 + (x2 - x1) * t), round(y1 + (y2 - y1) * t), abort, _STEP_PAUSE
                )
            try:
                await self._stay_on(goal, abort)
            except OffScreen:  # too late: it has to be let go wherever it is
                raise RuntimeError(
                    "the pointer left the screen that you see while it was dragging, so what was "
                    "dragged may have been dropped elsewhere; look at the screen"
                ) from None

    async def scroll(self, x: int, y: int, dy: int, abort=_never) -> None:
        """Scroll at a point; dy > 0 scrolls down."""
        async with self._action(abort):
            await self._aim(x, y, abort)
            for n in range(abs(dy)):
                if n:
                    await self._pause(abort, _WHEEL_PAUSE)
                # REL_WHEEL is positive when scrolling up.
                self.wheel.write(ecodes.EV_REL, ecodes.REL_WHEEL, -1 if dy > 0 else 1)
                self.wheel.syn()

    async def type_text(self, text: str, abort=_never, check=_allow) -> None:
        """Paste text with ctrl+v, which overwrites the clipboard. For `check` see _may_send."""
        async with self._action(abort):
            await self._may_send(abort, check)  # already here, to spare the clipboard
            await self.clipboard(text)
            await self._pause(abort)
            try:
                await self._chord([ecodes.KEY_LEFTCTRL, ecodes.KEY_V], abort, check)
            except NotSent as exc:
                exc.copied = True
                raise

    async def press(self, keys: list[str], abort=_never, check=_allow) -> None:
        # Modifiers first, in whatever order they are named: a key that went down before
        # them would act on its own, and be another than the chord that was checked.
        codes = sorted((key_code(key) for key in keys), key=lambda code: code not in MODIFIERS)
        async with self._action(abort):
            await self._chord(codes, abort, check)

    async def switch_screen(self, screen: str, abort=_never) -> None:
        """Work on the monitor that is called so, and bring the pointer to it."""
        goal = self.monitors.called(screen)
        if goal is None:
            words = ", ".join(self.monitors.words) or "only one"
            raise ValueError(f"no such screen; there are: {words}")
        async with self._action(abort):
            before, self.monitors.current = self.monitors.current, goal
            try:
                await self._reach(goal, abort)
            except BaseException:
                if self.monitors.current == goal:
                    self.monitors.current = before
                raise

    async def open_app(self, app: App, abort=_never) -> dict:
        """Switch to the application's window, or start it if it has none.

        "window" says what became of it: "active", "open" but not active, or "not seen".
        """
        async with self._action(abort):
            window = await self.windows.find(app.windows)
            if abort():
                raise Aborted
            if window:
                active = await self.windows.activate(window)
                return {"window": "active" if active else "open"}
            await self.launch(app.command)
            return {"window": await self._window_of(app, abort)}

    async def _window_of(self, app: App, abort) -> str:
        """Wait for the window of an application just started, and bring it to the front."""
        for _ in range(round(_APPEAR / _APPEAR_STEP)):
            await self._pause(abort, _APPEAR_STEP)
            with suppress(Unknown):
                window = await self.windows.find(app.windows)
                # The user may have gone to skyhand's window meanwhile, which then stays.
                there = await self.windows.user_is_there()
                if abort():
                    raise Aborted
                if window:
                    return "active" if not there and await self.windows.activate(window) else "open"
        return "not seen"

    def release_all(self) -> None:
        while self._held:
            device, code = self._held.pop()
            # A broken device must not stop the other keys being released.
            try:
                device.write(ecodes.EV_KEY, code, 0)
                device.syn()
            except Exception as exc:  # noqa: BLE001 - reported by type only
                log.warning("release failed, a key may be stuck: %s", type(exc).__name__)

    def close(self) -> None:
        self.release_all()
        for device in {id(d): d for d in (self.pointer, self.keyboard, self.wheel)}.values():
            device.close()

    @asynccontextmanager
    async def _action(self, abort):
        async with self._lock:
            if abort():
                raise Aborted
            try:
                yield
            finally:
                self.release_all()

    async def _pause(self, abort, seconds: float = _PAUSE) -> None:
        await self.sleep(seconds)
        if abort():
            raise Aborted

    async def _aim(self, x: int, y: int, abort) -> str | None:
        """Bring the pointer to the point on the monitor worked on, and return which that is.

        With several of them it is surely there on return, or this raises OffScreen.
        """
        goal = self.monitors.current
        await self._reach(goal, abort)
        await self._glide(x, y, abort)
        await self._stay_on(goal, abort)
        return goal

    async def _stay_on(self, goal: str | None, abort) -> None:
        """Raise unless the pointer is still on it. The user has a mouse too."""
        if goal is None and self.monitors.current is None:
            return
        here = self.monitors.current == goal and await self.monitors.is_here()
        if abort():
            raise Aborted
        if not here or self.monitors.current != goal:
            raise OffScreen

    async def _reach(self, goal: str | None, abort) -> None:
        """Bring the pointer to that monitor, where absolute motion then lands."""
        if goal is None:
            return
        for _ in range(_CROSSINGS):
            spot = await self.monitors.pointer()
            if abort():
                raise Aborted
            if spot is None:  # perhaps on an edge: this is the middle of whichever it is on
                await self._place((to_abs(500), to_abs(500)), abort)
            elif spot.name == goal:
                return
            else:
                await self._cross(spot.name, goal, abort)
        raise OffScreen

    async def _cross(self, start: str, goal: str, abort) -> None:
        """Go to the next monitor on the way: up to the side they share, and over it."""
        step = self.monitors.step(start, goal)
        if step is None:
            raise OffScreen
        await self._place(tuple(round(v * _ABS_MAX) for v in step.door), abort)
        axis = ecodes.REL_X if step.push[0] else ecodes.REL_Y
        for _ in range(_PUSHES):
            self.wheel.write(ecodes.EV_REL, axis, _PUSH * sum(step.push))
            self.wheel.syn()
            await self._pause(abort, _PUSH_PAUSE)
            spot = await self.monitors.pointer()
            if spot and spot.name != start:
                self._start = tuple(round(v * _ABS_MAX) for v in step.entry)
                return
        raise OffScreen

    def _axes(self, x: int, y: int) -> tuple[int, int]:
        rim = _RIM if self.monitors.current else 0
        return tuple(min(max(to_abs(v), rim), _ABS_MAX - rim) for v in (x, y))

    async def _glide(self, x: int, y: int, abort) -> None:
        """Travel to the point, starting and ending slowly."""
        end = self._axes(x, y)
        start = self._start or end
        way = min(1, math.dist(start, end) / _ABS_MAX)
        seconds = _GLIDE + (_GLIDE_MOST - _GLIDE) * way if way else 0
        steps = round(seconds / _STEP_PAUSE)
        for step in range(1, steps):
            t = step / steps
            eased = t * t * (3 - 2 * t)
            point = tuple(round(a + (b - a) * eased) for a, b in zip(start, end, strict=True))
            await self._place(point, abort, _STEP_PAUSE)
        await self._place(end, abort)

    async def _move(self, x: int, y: int, abort, seconds: float = _PAUSE) -> None:
        await self._place(self._axes(x, y), abort, seconds)

    async def _place(self, target: tuple[int, int], abort, seconds: float = _PAUSE) -> None:
        if target == self._position:
            # The kernel drops unchanged ABS values, which would leave the
            # cursor wherever the real mouse put it; nudge it off first.
            nudge = target[0] + (1 if target[0] < _ABS_MAX else -1)
            self.pointer.write(ecodes.EV_ABS, ecodes.ABS_X, nudge)
            self.pointer.syn()
        self.pointer.write(ecodes.EV_ABS, ecodes.ABS_X, target[0])
        self.pointer.write(ecodes.EV_ABS, ecodes.ABS_Y, target[1])
        self.pointer.syn()
        self._position = self._start = target
        await self._pause(abort, seconds)

    async def _may_send(self, abort, check) -> None:
        """Keys go to the active window, which must not be skyhand's own.

        `check` raises NotSent if it is not the one that the keys are meant for.
        """
        await self.windows.leave(self.monitors.current)  # nothing to wait for before check()
        await check()
        if abort():
            raise Aborted

    async def _chord(self, codes: list[int], abort, check) -> None:
        await self._may_send(abort, check)
        for code in codes:
            self._down(self.keyboard, code)
        await self._pause(abort)
        for code in reversed(codes):
            self._up(self.keyboard, code)

    def _down(self, device, code: int) -> None:
        # Recorded first, so a failed write is still released.
        self._held.append((device, code))
        device.write(ecodes.EV_KEY, code, 1)
        device.syn()

    def _up(self, device, code: int) -> None:
        device.write(ecodes.EV_KEY, code, 0)
        device.syn()
        with suppress(ValueError):  # release_all may have run meanwhile
            self._held.remove((device, code))


async def _wl_copy(text: str) -> None:
    try:
        process = await asyncio.create_subprocess_exec(
            *_WL_COPY,
            stdin=asyncio.subprocess.PIPE,
            # wl-copy forks to keep serving; a pipe here would never close.
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.DEVNULL,
        )
    except FileNotFoundError:
        raise RuntimeError("wl-copy not found: sudo apt install wl-clipboard") from None
    try:
        await asyncio.wait_for(process.communicate(text.encode()), 5)
    except BaseException:
        with suppress(ProcessLookupError):
            process.kill()
        raise
    if process.returncode:
        raise RuntimeError(f"wl-copy failed with status {process.returncode}")


class _VirtualDevice(UInput):
    """A uinput device that is only ever written to.

    evdev also opens the new /dev/input/eventN for reading. That is not
    permitted here, nor needed, and it retries for 2 s per device.
    """

    def _find_device(self, fd: int) -> None:
        return None


def open_desktop(windows: Windows | None = None, monitors: Monitors | None = None) -> Desktop:
    """Create the virtual devices. Needs write access to /dev/uinput."""
    absinfo = AbsInfo(0, 0, _ABS_MAX, 0, 0, 0)
    specs = (
        (
            "skyhand-pointer",
            {
                ecodes.EV_KEY: list(_BUTTONS.values()),
                ecodes.EV_ABS: [(ecodes.ABS_X, absinfo), (ecodes.ABS_Y, absinfo)],
            },
        ),
        ("skyhand-keyboard", {ecodes.EV_KEY: sorted(set(KEY_NAMES.values()))}),
        # Separate, because libinput may ignore a wheel on an absolute device.
        (
            "skyhand-wheel",
            {
                ecodes.EV_REL: [ecodes.REL_X, ecodes.REL_Y, ecodes.REL_WHEEL],
                ecodes.EV_KEY: [ecodes.BTN_LEFT],
            },
        ),
    )
    devices = []
    try:
        for name, capabilities in specs:
            devices.append(_VirtualDevice(capabilities, name=name))
    except BaseException:
        for device in devices:
            device.close()
        raise
    time.sleep(0.5)  # let the compositor pick the devices up
    pointer, keyboard, wheel = devices
    desktop = Desktop(
        pointer,
        keyboard,
        _wl_copy,
        wheel=wheel,
        windows=windows,
        launch=launch,
        monitors=monitors,
    )
    desktop._position = (0, 0)  # a new device's axes start at zero
    desktop._start = (to_abs(500), to_abs(500))  # nowhere is far from there
    return desktop
