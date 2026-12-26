"""Pasting text, and then giving the user back what they had copied.

Through ext-data-control-v1, which tells when somebody asks for the text: only then has the
paste landed. Without it, or if what is there cannot be given back, the text just stays.
What the user had copied is only ever in memory, and never in a log, a trace or an error.
"""

import asyncio
import fcntl
import logging
import os
import socket
import struct
import time
from collections.abc import Awaitable, Callable
from contextlib import suppress
from dataclasses import dataclass, field
from pathlib import Path
from typing import ClassVar

from .wayland import Wire, pack_text, read_text
from .windows import Listener

log = logging.getLogger(__name__)

_MANAGER = "ext_data_control_manager_v1"
_TEXT = ("text/plain;charset=utf-8", "UTF8_STRING", "text/plain")  # the best first
_OFFERED = (*_TEXT, "TEXT", "STRING")
_SECRET = "passwordmanagerhint"  # in the type that password managers add
_MAX = 1 << 20  # bytes of the user's that are kept
_READ = 0.3  # seconds that their application has to hand it over
_QUIET = 1.0  # after the latest request for the text: some applications ask more than once
_GIVE_UP = 60.0  # in a terminal the paste comes with ctrl+shift+v, which the user is asked about


class _Selection(Wire):
    needed: ClassVar = {"wl_seat": 1, _MANAGER: 1}

    def __init__(self, deadline: float):
        super().__init__(deadline)
        self.offer = 0  # what is on the clipboard; 0 for nothing
        self.kinds: dict[int, list[str]] = {}  # the types of each offer
        self._fds: list[int] = []

    def begin(self) -> None:
        super().begin()
        self._device = self._new(self._on_device)
        body = struct.pack("=II", self._device, self._bound["wl_seat"])
        self._send(self._bound[_MANAGER], 1, body)
        self.round_trip()

    def close(self) -> None:
        super().close()
        while self._fds:
            os.close(self._fds.pop())

    def receive(self, kind: str, fd: int) -> None:
        self._send(self.offer, 0, pack_text(kind), fd)

    def put(self, paste: "_Paste") -> None:
        source = self._new(lambda opcode, body: self._on_source(paste, opcode, body))
        self._send(self._bound[_MANAGER], 0, struct.pack("=I", source))
        for kind in _OFFERED:
            self._send(source, 0, pack_text(kind))
        self._send(self._device, 0, struct.pack("=I", source))

    def _read_some(self, flags: int) -> bytes:
        data, fds, _, _ = socket.recv_fds(self._socket, 65536, 16, flags | socket.MSG_CMSG_CLOEXEC)
        self._fds += fds
        return data

    def _on_device(self, opcode: int, body: bytes) -> None:
        (number,) = struct.unpack("=I", body) if body else (0,)
        if opcode == 0:
            kinds = self.kinds[number] = []
            self._handlers[number] = lambda _, body: kinds.append(read_text(body))
        elif opcode == 1:
            self.offer = number
            for old in set(self.kinds) - {number}:
                del self.kinds[old]
                self._destroy(old, 1)

    def _on_source(self, paste: "_Paste", opcode: int, body: bytes) -> None:
        if opcode == 0:
            fd = self._fds.pop(0)
            try:
                if _hand_over(fd, paste.text.encode()):
                    paste.asked_at = time.monotonic()
            finally:
                os.close(fd)
        else:
            paste.lost = True
        paste.news.set()


def _hand_over(fd: int, data: bytes) -> bool:
    """Write without ever waiting: a pipe takes this much at once, or its reader is odd."""
    os.set_blocking(fd, False)
    with suppress(OSError):
        if len(data) > fcntl.fcntl(fd, fcntl.F_GETPIPE_SZ):
            fcntl.fcntl(fd, fcntl.F_SETPIPE_SZ, len(data))
        return os.write(fd, data) == len(data)
    return False


@dataclass(eq=False)
class _Paste:
    text: str = field(repr=False)
    users: str = field(repr=False)  # what was there before
    asked_at: float | None = None  # when somebody last got the text
    lost: bool = False  # something else has been copied since
    news: asyncio.Event = field(default_factory=asyncio.Event, repr=False)
    after: str | None = field(default=None, repr=False)  # what to leave there; None: not known yet


class Clipboard:
    """Call it with the text to paste, then say with pasting() whether the keys go out."""

    def __init__(
        self,
        path: Path | None,
        copy: Callable[[str], Awaitable[None]],
        copy_at_exit: Callable[[str], object],
    ):
        """`copy` puts text there to stay, beyond the end of this program."""
        self._listener = Listener(path, _Selection)
        self._copy, self._copy_at_exit = copy, copy_at_exit
        self._paste: _Paste | None = None
        self._ending: asyncio.Task | None = None

    @property
    def busy(self) -> bool:
        return self._paste is not None

    async def __call__(self, text: str) -> None:
        if self._ending:
            self._ending.cancel()
            await asyncio.wait([self._ending])
        users = await self._users()
        if users and await self._put(_Paste(text, users)):
            return
        self._forget()
        await self._copy(text)

    def pasting(self, sent: bool) -> None:
        """Right before the keys go down, or once it is sure that they do not."""
        if not (paste := self._paste):
            return
        self._listener.ask(lambda wire: wire.catch_up())
        if not sent:
            paste.after = paste.users
        elif paste.asked_at is not None:
            # Read by something else, such as a clipboard manager, so that the next one to
            # ask need not be the application either.
            paste.after = paste.text
        self._ending = asyncio.create_task(self._end(paste))

    def close(self) -> None:
        """Whatever still waited for the text cannot get it any more."""
        paste = self._paste
        self._forget()
        if paste and not paste.lost:
            self._copy_at_exit(paste.after or paste.users)

    def _forget(self) -> None:
        self._paste = None
        self._listener.close()

    async def _users(self) -> str | None:
        """The user's text on the clipboard, if it can be given back later."""
        paste = self._paste
        if paste and await self._listener.sync() and not paste.lost:
            return None if paste.after == paste.text else paste.users
        try:
            return await self._read()
        except Exception as exc:  # noqa: BLE001 - by type only, as it may quote the text
            log.debug("clipboard not read: %s", type(exc).__name__)
            return None

    async def _read(self) -> str | None:
        if not await self._listener.open():
            return None
        wire = self._listener.wire
        kinds = wire.kinds.get(wire.offer, [])
        kind = next((kind for kind in _TEXT if kind in kinds), None)
        if not kind or any(_SECRET in kind.casefold() for kind in kinds):
            return None
        ours, theirs = os.pipe2(os.O_CLOEXEC | os.O_NONBLOCK)
        with os.fdopen(ours, "rb", buffering=0) as pipe:
            try:
                os.set_blocking(theirs, True)  # the application may not expect otherwise
                asked = self._listener.ask(lambda wire: wire.receive(kind, theirs))
            finally:
                os.close(theirs)
            data = await _all_of(pipe) if asked else b""
        return data.decode() if len(data) <= _MAX else None

    async def _put(self, paste: _Paste) -> bool:
        self._paste = paste
        return self._listener.ask(lambda wire: wire.put(paste)) and await self._listener.sync()

    async def _end(self, paste: _Paste) -> None:
        """Wait until the paste has landed, and leave on the clipboard what belongs there."""
        try:
            if paste.after is None:
                await self._landed(paste)
            if not await self._listener.sync() or paste.lost:
                return self._forget()
            await self._copy(paste.after)
        except Exception as exc:  # noqa: BLE001 - by type only
            # The text stays, for as long as this program runs.
            log.warning("clipboard not given back: %s", type(exc).__name__)
        else:
            self._forget()

    async def _landed(self, paste: _Paste) -> None:
        """Sets what to leave there, unless something else has been copied."""
        try:
            async with asyncio.timeout(_GIVE_UP):
                while paste.asked_at is None and not paste.lost:
                    paste.news.clear()
                    await paste.news.wait()
        except TimeoutError:
            paste.after = paste.text
            return
        while not paste.lost and (left := paste.asked_at + _QUIET - time.monotonic()) > 0:
            await asyncio.sleep(left)
        paste.after = paste.users


async def _all_of(pipe) -> bytes:
    """What comes until the other end closes it, but not much more than _MAX."""
    reader = asyncio.StreamReader()
    transport, _ = await asyncio.get_running_loop().connect_read_pipe(
        lambda: asyncio.StreamReaderProtocol(reader), pipe
    )
    try:
        return await asyncio.wait_for(reader.readexactly(_MAX + 1), _READ)
    except asyncio.IncompleteReadError as exc:
        return exc.partial
    finally:
        transport.close()
