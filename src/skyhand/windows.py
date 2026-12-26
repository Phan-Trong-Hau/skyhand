"""Which window is active, and getting skyhand's own out of the way.

On COSMIC, through its toplevel protocols. Elsewhere nothing is known and nothing done.
"""

import asyncio
import logging
import re
import struct
import time
from collections.abc import Callable, Collection
from contextlib import suppress
from pathlib import Path
from typing import ClassVar, NamedTuple

from .wayland import Missing, OutputWire, Wire, read_text

log = logging.getLogger(__name__)

APP_ID = "io.github.phan_trong_hau.skyhand"  # desktopName in desktop/package.json
# In a browser the page is one tab of a window, which bears the title of the active one.
_BROWSERS = re.compile(r"brave|chrom|firefox|edge|vivaldi|opera|zen|librewolf", re.IGNORECASE)
# In lower case in a tab that still shows the page of an older version.
_PAGE = re.compile(r"[Ss]kyhand( [-–—] [^-–—]*)?")

_LIST = "ext_foreign_toplevel_list_v1"
_INFO = "zcosmic_toplevel_info_v1"
_MANAGER = "zcosmic_toplevel_manager_v1"
_MINIMIZED, _ACTIVATED = 1, 2
_ACTIVATE, _MINIMIZE, _RESTORE = 2, 5, 6
_ANSWER = 1.0  # seconds that the compositor has for one question
_WRITE = 0.02  # and for taking it in: the event loop waits for that
_LOOK = 0.02
_AFTERMATH = 1.0  # seconds after an action in which it may still close the window in front


class NotSent(Exception):
    """Keys must not be sent now, and none were. Its text is for the model."""

    copied = False  # whether text has reached the clipboard all the same


class Unknown(NotSent):
    """It is not known where keys would go."""

    def __init__(self):
        super().__init__(
            "nothing was sent: the desktop does not say which window is active; try once more, "
            "then tell the user"
        )


class HasFocus(NotSent):
    """Keys would go to skyhand itself."""

    def __init__(self):
        super().__init__(
            "nothing was sent: Skyhand's own window has the focus and no other window could be "
            "activated; ask the user to click into the window they mean"
        )


class UserIsThere(NotSent):
    """The user has gone to skyhand's window, which must stay under their hands."""

    def __init__(self):
        super().__init__(
            "not done: the user is using Skyhand's own window. Do not try again until they say or "
            "write something, or a [skyhand] note tells you that they have left it"
        )


class Elsewhere(NotSent):
    """The user was asked about another window than the one that is active now."""

    def __init__(self):
        super().__init__(
            "nothing was sent: the window that the user was asked about is no longer the "
            "active one. Look at the screen, and click what you need there if keys cannot reach it"
        )


class Closed(NotSent):
    """No window was active when the user was asked, and asking has taken the focus."""

    def __init__(self):
        super().__init__(
            "nothing was sent: no window had the focus when the user was asked. If the app "
            "launcher or a menu was open, asking has closed it, and would do so again. To open an "
            "application, call open_app with its name. For anything else look at the screen, and "
            "click what you need there"
        )


class Moved(NotSent):
    """skyhand had the focus and has just given it to another window, which the model must see."""

    def __init__(self):
        super().__init__(
            "nothing was sent: Skyhand's own window had the focus, and now the window named here "
            "has it; look at this picture, and call again if that is where the keys should go"
        )


class OtherScreen(NotSent):
    """The active window is on a monitor that the model does not see, or that cannot be told."""

    def __init__(self):
        super().__init__(
            "nothing was sent: the active window is not on the screen that you see, so keys "
            "would go where you cannot see them. Click into a window on this screen, or call "
            "switch_screen"
        )


class Window(NamedTuple):
    app: str
    title: str


class _Toplevel:
    def __init__(self):
        self.app = self.title = ""
        self.handle = 0  # at the compositor
        self.states: tuple[int, ...] = ()
        self.used = False  # active at some time since the connection began
        self.outputs: set[int] = set()  # our objects for those that it is on

    @property
    def is_app(self) -> bool:
        return self.app == APP_ID

    @property
    def is_ours(self) -> bool:
        return self.is_app or bool(_BROWSERS.search(self.app) and _PAGE.fullmatch(self.title))

    @property
    def is_active(self) -> bool:
        return _ACTIVATED in self.states

    @property
    def is_minimized(self) -> bool:
        return _MINIMIZED in self.states


class _Toplevels(OutputWire):
    # The compositor introduces the windows as soon as the list is bound.
    needed: ClassVar = {_INFO: 2, _MANAGER: 1, "wl_seat": 1, _LIST: 1}

    def __init__(self, deadline: float):
        super().__init__(deadline)
        self.windows: list[_Toplevel] = []  # the one that was active last comes last
        self.others_focused = 0  # how often a window that is not skyhand's became active
        self.described = False  # whether the compositor has said which is active

    def begin(self) -> None:
        super().begin()
        if self._globals[_INFO][1] < 2:
            raise Missing("too old")
        self.round_trip()  # the windows; their states come when the compositor sees fit

    def _on_globals(self) -> None:
        # First: of a window that it introduces, COSMIC names only outputs bound by then.
        for name in self.outputs:
            self._bind_output(name)

    def _on_global(self, name: int, interface: str, version: int) -> None:
        super()._on_global(name, interface, version)
        if interface == "wl_output" and self._bound:
            self._bind_output(name)

    def ask(self, request: int, window: _Toplevel) -> None:
        body = struct.pack("=I", window.handle)
        if request == _ACTIVATE:
            body += struct.pack("=I", self._bound["wl_seat"])
        self._send(self._bound[_MANAGER], request, body)

    def _on_event(self, interface: str, opcode: int, body: bytes) -> None:
        if interface == _LIST and opcode == 0:
            self._add(*struct.unpack("=I", body))
        elif interface == _INFO and opcode == 2:
            self.described = True

    def _add(self, listed: int) -> None:
        window = _Toplevel()

        def on_listed(opcode: int, body: bytes) -> None:
            match opcode:
                case 0:
                    self.windows.remove(window)
                    self._destroy(window.handle, 0)
                    self._destroy(listed, 0)
                case 2:
                    window.title = read_text(body)
                case 3:
                    window.app = read_text(body)

        def on_state(opcode: int, body: bytes) -> None:
            if opcode == 4:
                window.outputs.add(*struct.unpack("=I", body))
            elif opcode == 5:
                window.outputs.discard(*struct.unpack("=I", body))
            elif opcode == 8:
                was_active = window.is_active
                window.states = struct.unpack(f"={len(body) // 4 - 1}I", body[4:])
                if window.is_active:
                    window.used = True
                    self.others_focused += not (was_active or window.is_ours)
                    self.windows.remove(window)
                    self.windows.append(window)

        self._handlers[listed] = on_listed
        window.handle = self._new(on_state)
        self.windows.insert(0, window)
        self._send(self._bound[_INFO], 1, struct.pack("=II", window.handle, listed))


class Listener[W: Wire]:
    """A connection whose events the event loop handles as they come. It never blocks the loop."""

    def __init__(
        self,
        path: Path | None,
        make: Callable[[float], W],
        heard: Callable[[], None] = lambda: None,
    ):
        """`heard` is called after events have been handled."""
        self._path = path
        self._make = make
        self._heard = heard
        self._opening = asyncio.Lock()
        self._waiting: set[asyncio.Event] = set()
        self._opened = False  # once
        self.wire: W | None = None
        # Whether this desktop does not have what is needed, as opposed to failing now. Only
        # its own complete list says so: any other error may pass.
        self.absent = path is None

    def look_again(self) -> None:
        """Find out anew whether this desktop has what is needed."""
        if not self.wire:
            self.absent, self._opened = self._path is None, False

    async def open(self) -> bool:
        async with self._opening:
            if self.wire or self.absent:
                return self.wire is not None
            loop = asyncio.get_running_loop()
            connecting = loop.run_in_executor(None, self._connect)
            try:
                wire = await asyncio.shield(connecting)
            except asyncio.CancelledError:
                connecting.add_done_callback(_close_late)
                raise
            except Exception as exc:  # noqa: BLE001 - whatever came may not even parse
                log.debug("not available: %s", type(exc).__name__)
                self.absent = isinstance(exc, Missing) and not self._opened
                return False
            self.wire, self._loop, self._opened = wire, loop, True
            loop.add_reader(wire.fileno(), self._read)
            return True

    def close(self) -> None:
        wire, self.wire = self.wire, None
        if wire:
            if not self._loop.is_closed():
                self._loop.remove_reader(wire.fileno())
            wire.close()
        for event in self._waiting:
            event.set()

    def ask(self, question: Callable[[W], None]) -> bool:
        """Do something with the connection, and give up on it if it is broken."""
        if not self.wire:
            return False
        self.wire.deadline = time.monotonic() + _WRITE
        try:
            question(self.wire)
        except Exception as exc:  # noqa: BLE001 - whatever came may not even parse
            log.warning("compositor lost: %s", type(exc).__name__)
            self.close()
            return False
        return True

    async def sync(self) -> bool:
        """Whether everything that the compositor had to say by now has been handled."""
        wire, answered = self.wire, asyncio.Event()
        self._waiting.add(answered)
        try:
            if self.ask(lambda wire: wire.sync(answered.set)):
                await asyncio.wait_for(answered.wait(), _ANSWER)
        except TimeoutError:
            return False
        finally:
            self._waiting.discard(answered)
        return self.wire is not None and self.wire is wire

    def _connect(self) -> W:
        wire = self._make(time.monotonic() + _ANSWER)
        try:
            wire.connect(self._path)
            wire.begin()
        except BaseException:
            wire.close()
            raise
        return wire

    def _read(self) -> None:
        if self.ask(lambda wire: wire.catch_up()):
            self._heard()


def _close_late(connecting: asyncio.Future) -> None:
    if not connecting.cancelled() and not connecting.exception():
        connecting.result().close()


class Windows:
    """The desktop's windows, by the compositor's word. Belongs to the event loop."""

    def __init__(self, path: Path | None, patience: float = 1.0):
        self._listener = Listener(path, _Toplevels, self._note_focus)
        self._patience = patience  # seconds, for one request to show its effect
        self.times_away = 0  # how often step_aside has minimised skyhand
        self.times_focused = 0  # how often skyhand has become the active window
        self.left_at = float("-inf")  # when it last stopped being that (time.monotonic)
        self._focused = False
        self._looked = False  # once: until then, windows are still being introduced
        self._raising = False  # by show(), so that is not the user
        self._acting_until = float("-inf")  # the model
        self._pressing = False  # by an action that can choose a window, and has not yet
        self._front: tuple[_Toplevels, _Toplevel] | None = None  # the last one active
        self._excused_until = float("-inf")  # for news of why skyhand has become active
        self._taken = False  # the user has gone to it, and has not handed over again

    async def open(self) -> bool:
        """At the start of each session. False if keys will be refused, as nothing is known."""
        self._listener.look_again()
        try:
            await self._look()
        except Unknown:
            log.warning("the desktop does not answer (is this a Wayland session?): no keys")
            return False
        if self._listener.absent:
            log.warning("this desktop does not tell which window is active: keys are not checked")
        return True

    def close(self) -> None:
        self._listener.close()

    @property
    def front(self) -> object | None:
        """The active window, as last told: fresh right after leave(). None if not known."""
        wire = self._listener.wire
        if not (wire and wire.described):
            return None
        return next((w for w in reversed(wire.windows) if w.is_active), None)

    @property
    def others_focused(self) -> object:
        """Changes when another window than skyhand's becomes active, or may have unseen."""
        wire = self._listener.wire
        return wire and (wire, wire.others_focused)

    async def active(self) -> Window | None:
        """The active window; None also where that cannot be known."""
        with suppress(Unknown):
            now = await self.focus()
            return Window(now.app, now.title) if now else None
        return None

    async def focus(self) -> object | None:
        """What tells the active window from all others, or None if none is. Raises Unknown."""
        return next((w for w in reversed(await self._look()) if w.is_active), None)

    async def is_on(self, output: str) -> bool:
        """Whether a window other than skyhand's is active and surely on the output with that
        name. Raises Unknown.
        """
        return self._is_on(await self._look_for_output(), output)

    async def _look_for_output(self) -> list[_Toplevel]:
        """The windows, asked anew once if it is not known where the active one is: it may have
        come to an output before we had bound that, and then nobody says so.
        """
        windows = await self._look()
        if any(w.is_active and not w.is_ours and not w.outputs for w in windows):
            self._listener.close()
            windows = await self._look()
        return windows

    def _is_on(self, windows: list[_Toplevel], output: str) -> bool:
        active = [w for w in windows if w.is_active]
        if len(active) != 1 or active[0].is_ours or not self._listener.wire:
            return False
        names = self._listener.wire.output_names
        return {names.get(number) for number in active[0].outputs} == {output}

    async def beside(self) -> bool:
        """Whether skyhand is in sight without being active. Raises Unknown."""
        ours = [w for w in await self._look() if w.is_ours and not w.is_minimized]
        return bool(ours) and not _focused(ours)

    async def user_is_there(self) -> bool:
        """Whether the user has gone to skyhand's window by themselves, and is still in it."""
        with suppress(Unknown):
            await self._look()
        return self._taken

    def acting(self, on: bool, presses: bool = False) -> None:
        """An action of the model's begins or ends; `presses` if it can choose a window."""
        self._acting_until = float("inf") if on else time.monotonic() + _AFTERMATH
        self._pressing = on and presses

    def hand_over(self) -> None:
        """The user wants the model to go on, though they are still in skyhand's window."""
        self._taken = False

    async def leave(self, output: str | None = None) -> None:
        """Make sure that keys do not go to skyhand, nor to a window on another output than the
        one named, or raise NotSent. One look decides both: nothing may change in between.
        """
        windows = await (self._look_for_output() if output else self._look())
        if _focused(windows):
            await self.step_aside()
            if _focused(await self._look()):
                raise HasFocus
            raise Moved
        if output and not self._is_on(windows, output):
            raise OtherScreen

    async def step_aside(self) -> None:
        """Minimise skyhand and give the focus back.

        Back to the window used before it, or if that is not known, to the one that the
        compositor chooses. Raises UserIsThere if it was the user who went there.
        """
        windows = await self._look()
        if self._taken:
            raise UserIsThere
        had_focus = _focused(windows)
        others = [w for w in windows if w.used and not w.is_ours and not w.is_minimized]
        before = others[-1] if others else None
        shown = [w for w in windows if w.is_app and not w.is_minimized]
        for window in shown:
            self._ask(_MINIMIZE, window)
        if shown:
            self.times_away += 1
            await self._until(lambda: all(w.is_minimized for w in shown))
        if had_focus and before and not before.is_active:
            self._ask(_ACTIVATE, before)
            await self._until(lambda: before.is_active)

    async def show(self, for_user: bool = False) -> None:
        """Bring skyhand up, for the user to answer it, or because the user wants it."""
        self._raising = not for_user
        try:
            await self._raise()
        finally:
            self._raising = False

    async def _raise(self) -> None:
        ours = [w for w in await self._look() if w.is_ours]
        if not ours or ours[-1].is_active:
            return
        await self._bring_up(ours[-1])

    async def find(self, app_ids: Collection[str]) -> object | None:
        """The window used last of those with such an app id, in lower case. Raises Unknown.

        Never skyhand's own. None also where windows are not known.
        """
        fits = [w for w in await self._look() if not w.is_ours and w.app.casefold() in app_ids]
        return fits[-1] if fits else None

    async def activate(self, window: object) -> bool:
        """Bring up a window that find() gave; whether it is the active one then."""
        await self._bring_up(window)
        with suppress(Unknown):
            return await self.focus() is window
        return False

    async def _bring_up(self, window: _Toplevel) -> None:
        if window.is_minimized:
            self._ask(_RESTORE, window)
        self._ask(_ACTIVATE, window)
        await self._until(lambda: window.is_active)

    def _note_focus(self) -> None:
        wire = self._listener.wire
        if not (wire and wire.described):
            return
        active = next((w for w in reversed(wire.windows) if w.is_active), None)
        before, self._focused = self._focused, _focused(wire.windows)
        now = time.monotonic()
        if not self._focused:
            self._taken = False
            if before:
                self.left_at = now
        elif not before:
            self.times_focused += 1
            self._excused_until = min(self._acting_until, now + _AFTERMATH)
            by_model = self._raising or self._pressing or self._front_gave_way(wire, active)
            self._pressing = False  # one press explains one change
            self._taken = self._looked and not by_model
        elif self._taken and self._front_gave_way(wire, active):  # told only now
            self._taken = False
        if active and not self._focused:
            self._front = wire, active

    def _front_gave_way(self, wire: _Toplevels, active: _Toplevel) -> bool:
        """Whether an action has just closed or minimised the window in front of skyhand's,
        or has turned it into ours by going to another tab. The time alone proves nothing: the
        user may come right after an action.
        """
        if time.monotonic() >= self._excused_until or not self._front:
            return False
        its_wire, front = self._front
        gone = front not in wire.windows or front.is_minimized or front is active
        return its_wire is wire and gone

    async def _look(self) -> list[_Toplevel]:
        """The windows as they are now; none on a desktop that has never told.

        One that did tell, and now does not, is asked anew once: what was known is old.
        """
        for _ in range(2):
            if await self._connected() and await self._listener.sync():
                self._looked = True
                return list(self._listener.wire.windows)
            if self._listener.absent:
                return []
            self._listener.close()
        raise Unknown

    async def _connected(self) -> bool:
        if not await self._listener.open():
            return False
        wire = self._listener.wire
        if not wire.described and wire.windows:
            await self._until(lambda: wire.described)
        return wire.described or not wire.windows

    def _ask(self, request: int, window: _Toplevel) -> None:
        self._listener.ask(lambda wire: wire.ask(request, window))

    async def _until(self, true: Callable[[], bool]) -> None:
        end = time.monotonic() + self._patience
        while await self._listener.sync() and not true() and time.monotonic() < end:
            await asyncio.sleep(_LOOK)


def _focused(windows: list[_Toplevel]) -> bool:
    return any(w.is_ours and w.is_active for w in windows)
