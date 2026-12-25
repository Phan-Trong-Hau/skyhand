"""Which window is active, and getting skyhand's own out of the way.

On COSMIC, through its toplevel protocols. Elsewhere nothing is known and nothing done.
"""

import asyncio
import logging
import re
import struct
import time
from collections.abc import Callable
from contextlib import suppress
from pathlib import Path
from typing import ClassVar, NamedTuple

from .wayland import CaptureError, Wire, read_text

log = logging.getLogger(__name__)

APP_ID = "io.github.phan_trong_hau.skyhand"  # desktopName in desktop/package.json
# In a browser the page is one tab of a window, which bears the title of the active one.
_BROWSERS = re.compile(r"brave|chrom|firefox|edge|vivaldi|opera|zen|librewolf", re.IGNORECASE)
_PAGE = re.compile(r"skyhand( [-–—] [^-–—]*)?")

_LIST = "ext_foreign_toplevel_list_v1"
_INFO = "zcosmic_toplevel_info_v1"
_MANAGER = "zcosmic_toplevel_manager_v1"
_MINIMIZED, _ACTIVATED = 1, 2
_ACTIVATE, _MINIMIZE, _RESTORE = 2, 5, 6
_ANSWER = 0.3  # seconds that the compositor has for one question; the event loop waits
_LOOK = 0.02


class HasFocus(Exception):
    """Keys would go to skyhand itself."""

    def __init__(self):
        super().__init__(
            "nothing was sent: skyhand's own window has the focus and no other window could be "
            "activated; ask the user to click into the window they mean"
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


class _Toplevels(Wire):
    # The compositor introduces the windows as soon as the list is bound.
    needed: ClassVar = {_INFO: 2, _MANAGER: 1, "wl_seat": 1, _LIST: 1}

    def __init__(self, deadline: float):
        super().__init__(deadline)
        self.windows: list[_Toplevel] = []  # the one that was active last comes last
        self.described = False  # whether the compositor has said which is active

    def begin(self) -> None:
        super().begin()
        if self._globals[_INFO][1] < 2:
            raise CaptureError("too old")
        self.round_trip()  # the windows; their states come when the compositor sees fit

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
            if opcode == 8:
                window.states = struct.unpack(f"={len(body) // 4 - 1}I", body[4:])
                if window.is_active:
                    window.used = True
                    self.windows.remove(window)
                    self.windows.append(window)

        self._handlers[listed] = on_listed
        window.handle = self._new(on_state)
        self.windows.insert(0, window)
        self._send(self._bound[_INFO], 1, struct.pack("=II", window.handle, listed))


class Listener[W: Wire]:
    """A connection whose events the running event loop handles as they come."""

    def __init__(self, path: Path | None, make: Callable[[float], W]):
        self._path = path
        self._make = make
        self.wire: W | None = None

    def open(self) -> bool:
        if self.wire or self._path is None:
            return self.wire is not None
        wire = self._make(time.monotonic() + 1)
        try:
            wire.connect(self._path)
            wire.begin()
        except (OSError, CaptureError) as exc:
            log.debug("not available: %s", exc)
            wire.close()
            return False
        self.wire = wire
        asyncio.get_running_loop().add_reader(wire.fileno(), self._read)
        return True

    def close(self) -> None:
        wire, self.wire = self.wire, None
        if wire:
            with suppress(RuntimeError):  # the loop has closed
                asyncio.get_running_loop().remove_reader(wire.fileno())
            wire.close()

    def ask(self, question: Callable[[W], None]) -> bool:
        """Do something with the connection, and give up on it if it is broken."""
        if not self.wire:
            return False
        self.wire.deadline = time.monotonic() + _ANSWER
        try:
            question(self.wire)
        except TimeoutError:
            return False  # it is busy; what is known has to do
        except (OSError, CaptureError) as exc:
            log.warning("compositor lost: %s", type(exc).__name__)
            self.close()
            return False
        return True

    def _read(self) -> None:
        self.ask(lambda wire: wire.catch_up())


class Windows:
    """The desktop's windows, by the compositor's word. Belongs to the event loop."""

    def __init__(self, path: Path | None, patience: float = 1.0):
        self._listener = Listener(path, _Toplevels)
        self._patience = patience  # seconds, for one request to show its effect
        self.times_away = 0  # how often step_aside has minimised skyhand

    async def open(self) -> None:
        if self._listener.open():
            wire = self._listener.wire
            await self._until(lambda: wire.described or not wire.windows)

    def close(self) -> None:
        self._listener.close()

    def active(self) -> Window | None:
        """The active window; None also where that cannot be known."""
        now = next((w for w in reversed(self._now()) if w.is_active), None)
        return Window(now.app, now.title) if now else None

    async def leave(self) -> None:
        """Make sure that keys do not go to skyhand, or raise HasFocus."""
        if self._has_focus():
            await self.step_aside()
            if self._has_focus():
                raise HasFocus

    async def step_aside(self) -> bool:
        """Minimise skyhand and give the focus back; True if its window was in sight.

        Back to the window used before it, or if that is not known, to the one that the
        compositor chooses.
        """
        windows = self._now()
        had_focus = self._has_focus()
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
        return bool(shown)

    async def show(self) -> None:
        """Bring skyhand up, for the user to answer it."""
        ours = [w for w in self._now() if w.is_ours]
        if not ours or ours[-1].is_active:
            return
        if ours[-1].is_minimized:
            self._ask(_RESTORE, ours[-1])
        self._ask(_ACTIVATE, ours[-1])
        await self._until(lambda: ours[-1].is_active)

    def _has_focus(self) -> bool:
        return any(w.is_ours and w.is_active for w in self._now())

    def _now(self) -> list[_Toplevel]:
        self._listener.ask(lambda wire: wire.round_trip())
        return list(self._listener.wire.windows) if self._listener.wire else []

    def _ask(self, request: int, window: _Toplevel) -> None:
        self._listener.ask(lambda wire: wire.ask(request, window))

    async def _until(self, true: Callable[[], bool]) -> None:
        end = time.monotonic() + self._patience
        while self._listener.wire and time.monotonic() < end:
            self._now()
            if true():
                return
            await asyncio.sleep(_LOOK)
