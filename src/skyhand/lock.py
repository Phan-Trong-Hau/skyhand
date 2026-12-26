"""Tells when the user's session is locked, by logind's word on the system bus.

COSMIC locks the screen when logind sends the session "Lock", and every way to lock it there
goes through that: the shortcut, the power menu, the idle time and `loginctl lock-session`.
It tells nobody else: its lock leaves logind's LockedHint unset, and ext-session-lock informs
only the client that locks. A small client, as in wayland.py: a few messages are all it takes.
"""

import asyncio
import itertools
import logging
import os
import struct
from collections import deque
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from pathlib import Path
from typing import NamedTuple

log = logging.getLogger(__name__)

SYSTEM_BUS = Path("/run/dbus/system_bus_socket")
_LOGIND = "org.freedesktop.login1"
_SESSION = f"{_LOGIND}.Session"
_BUS = "org.freedesktop.DBus"
_CALL, _REPLY, _ERROR, _SIGNAL = 1, 2, 3, 4
_PATH, _INTERFACE, _MEMBER, _REPLY_TO, _DESTINATION, _SENDER, _SIGNATURE = 1, 2, 3, 5, 6, 7, 8
_MAX_MESSAGE = 1 << 20  # bytes, of one that is looked at
_LONGEST = 1 << 27  # that D-Bus knows; beyond it the stream itself makes no sense
_ANSWER = 5.0  # seconds that the bus has for one question
_RETRY = 5.0


class _Message(NamedTuple):
    kind: int
    fields: dict[int, object]
    order: str  # "<" or ">", the sender's choice
    body: bytes


async def _nobody() -> None:
    pass


async def until_locked(
    unnoticed: Callable[[], Awaitable[None]] = _nobody, path: Path = SYSTEM_BUS
) -> None:
    """Return once the session is locked, or once that can no longer be told.

    A lock may fall into any gap in the watch, and nothing says so afterwards: a watch that
    was there and is lost therefore counts as one. Where there has never been a watch,
    `unnoticed` is called once, and the bus is asked again: first at once, then now and then.
    """
    for attempt in itertools.count():
        watch = _Watch()
        try:
            async with watch.over(path) as bus:
                await watch.wait(bus)
            return
        except Exception as exc:  # noqa: BLE001 - whatever came may not even parse
            if watch.ready:
                log.warning("taken for a locked screen: %s", type(exc).__name__)
                return
            if attempt == 1:
                log.warning("a locked screen will not be noticed: %s", type(exc).__name__)
                await unnoticed()
        if attempt:
            await asyncio.sleep(_RETRY)


class _Bus:
    def __init__(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
        self._reader, self._writer = reader, writer
        self._serials = itertools.count(1)
        self._early: deque[_Message] = deque()  # signals that came before an answer

    async def greet(self) -> None:
        self._writer.write(b"\0AUTH EXTERNAL " + str(os.getuid()).encode().hex().encode() + b"\r\n")
        if not (await self._reader.readuntil(b"\r\n")).startswith(b"OK "):
            raise ConnectionError("refused")
        self._writer.write(b"BEGIN\r\n")
        await self.ask("Hello")

    async def ask(self, member: str, *args: str) -> _Message:
        """Call the bus itself."""
        return await self.call(_BUS, "/org/freedesktop/DBus", _BUS, member, *args)

    async def session(self) -> str:
        """The user's graphical session, also for a process that belongs to none."""
        reply = await self.call(
            _LOGIND,
            "/org/freedesktop/login1/user/self",
            f"{_BUS}.Properties",
            "Get",
            f"{_LOGIND}.User",
            "Display",
        )
        signature, at = _signature(reply.body, 0)
        if signature != "(so)":
            raise ValueError("not a session")
        _, at = _text(reply.body, _aligned(at, 8), reply.order)
        path, _ = _text(reply.body, at, reply.order)
        if not path.startswith("/org/freedesktop/login1/session/") or "'" in path:
            raise LookupError("no graphical session")
        return path

    async def call(self, to: str, path: str, interface: str, member: str, *args: str) -> _Message:
        serial = next(self._serials)
        self._writer.write(_packed(serial, to, path, interface, member, args))
        while True:
            message = await self._read()
            if message.fields.get(_REPLY_TO) == serial:
                if message.kind != _REPLY:
                    raise ConnectionError("the bus answered with an error")
                return message
            if message.kind == _SIGNAL:
                self._early.append(message)

    async def next_signal(self) -> _Message:
        return self._early.popleft() if self._early else await self._read()

    async def _read(self) -> _Message:
        """The next message that makes sense. Any other is skipped by the length it declares."""
        while True:
            start = await self._reader.readexactly(16)
            order = {ord("l"): "<", ord("B"): ">"}[start[0]]
            body, _, fields = struct.unpack(f"{order}III", start[4:])
            size = _aligned(fields, 8) + body
            if size > _LONGEST:
                raise ValueError("not D-Bus")
            if size > _MAX_MESSAGE:
                await self._skip(size)
                continue
            rest = await self._reader.readexactly(size)
            try:
                found = _fields(rest[:fields], order)
            except (ValueError, IndexError, struct.error):
                continue
            return _Message(start[1], found, order, rest[size - body :])

    async def _skip(self, size: int) -> None:
        while size:
            size -= len(await self._reader.readexactly(min(size, 1 << 16)))


class _Watch:
    def __init__(self):
        self.ready = False  # from then on no lock goes unnoticed
        self._session = self._owner = ""

    @asynccontextmanager
    async def over(self, path: Path) -> AsyncIterator[_Bus]:
        async with asyncio.timeout(_ANSWER):
            reader, writer = await asyncio.open_unix_connection(path)
        try:
            bus = _Bus(reader, writer)
            async with asyncio.timeout(_ANSWER):
                await self._begin(bus)
            self.ready = True
            yield bus
        finally:
            writer.close()

    async def _begin(self, bus: _Bus) -> None:
        await bus.greet()
        self._session = await bus.session()
        lock = f"sender='{_LOGIND}',interface='{_SESSION}',member='Lock',path='{self._session}'"
        # logind may start anew, as after an update, and then has another unique name.
        owner = f"sender='{_BUS}',interface='{_BUS}',member='NameOwnerChanged',arg0='{_LOGIND}'"
        for rule in (lock, owner):
            await bus.ask("AddMatch", f"type='signal',{rule}")
        reply = await bus.ask("GetNameOwner", _LOGIND)  # last: what comes after it is newer
        self._owner, _ = _text(reply.body, 0, reply.order)

    async def wait(self, bus: _Bus) -> None:
        while not self._is_lock(await bus.next_signal()):
            pass

    def _is_lock(self, message: _Message) -> bool:
        """The rules do not keep out what another program sends to us alone, so look at the sender."""
        if _has(message, {_SENDER: _BUS, _INTERFACE: _BUS, _MEMBER: "NameOwnerChanged"}):
            name, at = _text(message.body, 0, message.order)
            _, at = _text(message.body, at, message.order)
            if name == _LOGIND:
                self._owner, _ = _text(message.body, at, message.order)
            return False
        return bool(self._owner) and _has(
            message,
            {_SENDER: self._owner, _PATH: self._session, _INTERFACE: _SESSION, _MEMBER: "Lock"},
        )


def _has(message: _Message, wanted: dict[int, str]) -> bool:
    return message.kind == _SIGNAL and wanted.items() <= message.fields.items()


def _packed(
    serial: int, to: str, path: str, interface: str, member: str, args: tuple[str, ...]
) -> bytes:
    fields = b""
    named = [(_PATH, "o", path), (_INTERFACE, "s", interface), (_MEMBER, "s", member)]
    for code, kind, value in [*named, (_DESTINATION, "s", to)]:
        fields = _padded(fields, 8) + bytes([code, 1, ord(kind), 0]) + _pack_text(value)
    if args:
        signature = b"s" * len(args)
        fields = _padded(fields, 8) + bytes([_SIGNATURE, 1, ord("g"), 0, len(args)])
        fields += signature + b"\0"
    body = b""
    for value in args:
        body = _padded(body, 4) + _pack_text(value)
    start = struct.pack("<4BIII", ord("l"), _CALL, 0, 1, len(body), serial, len(fields))
    return _padded(start + fields, 8) + body


def _fields(data: bytes, order: str) -> dict[int, object]:
    found, at = {}, 0
    while at < len(data):
        at = _aligned(at, 8)
        code = data[at]
        kind, at = _signature(data, at + 1)
        if kind in ("s", "o"):
            found[code], at = _text(data, at, order)
        elif kind == "g":
            found[code], at = _signature(data, at)
        elif kind == "u":
            at = _aligned(at, 4)
            (found[code],) = struct.unpack_from(f"{order}I", data, at)
            at += 4
        else:
            raise ValueError("an unknown field")
    return found


def _aligned(at: int, to: int) -> int:
    return at + -at % to


def _padded(data: bytes, to: int) -> bytes:
    return data + bytes(-len(data) % to)


def _pack_text(text: str) -> bytes:
    raw = text.encode()
    return struct.pack("<I", len(raw)) + raw + b"\0"


def _text(data: bytes, at: int, order: str) -> tuple[str, int]:
    at = _aligned(at, 4)
    (length,) = struct.unpack_from(f"{order}I", data, at)
    end = at + 4 + length
    return data[at + 4 : end].decode(), end + 1


def _signature(data: bytes, at: int) -> tuple[str, int]:
    end = at + 1 + data[at]
    return data[at + 1 : end].decode(), end + 1
