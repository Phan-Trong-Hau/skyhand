"""Tells when the user's session is locked, by logind's word on the system bus.

COSMIC locks the screen when logind sends the session "Lock", and every way to lock it there
goes through that: the shortcut, the power menu, the idle time and `loginctl lock-session`.
It tells nobody else: its lock leaves logind's LockedHint unset, and ext-session-lock informs
only the client that locks. A small client, as in wayland.py: four messages are all it takes.
"""

import asyncio
import itertools
import logging
import os
import struct
from pathlib import Path
from typing import NamedTuple

log = logging.getLogger(__name__)

SYSTEM_BUS = Path("/run/dbus/system_bus_socket")
_LOGIND = "org.freedesktop.login1"
_SESSION = f"{_LOGIND}.Session"
_BUS = "org.freedesktop.DBus"
_CALL, _REPLY, _ERROR, _SIGNAL = 1, 2, 3, 4
_PATH, _INTERFACE, _MEMBER, _REPLY_TO, _DESTINATION, _SIGNATURE = 1, 2, 3, 5, 6, 8
_MAX_MESSAGE = 1 << 20
_ANSWER = 5.0  # seconds that the bus has for one question
_RETRY = 5.0


class _Message(NamedTuple):
    kind: int
    fields: dict[int, object]
    order: str  # "<" or ">", the sender's choice
    body: bytes


async def until_locked(path: Path = SYSTEM_BUS) -> None:
    """Return once the session is locked. Where that cannot be known, wait for ever."""
    said = False
    while True:
        try:
            return await _wait_for_lock(path)
        except Exception as exc:  # noqa: BLE001 - whatever came may not even parse
            if not said:
                log.warning("a locked screen will not be noticed: %s", type(exc).__name__)
            said = True
        await asyncio.sleep(_RETRY)


async def _wait_for_lock(path: Path) -> None:
    reader, writer = await asyncio.open_unix_connection(path)
    try:
        async with asyncio.timeout(_ANSWER):
            bus = _Bus(reader, writer)
            await bus.greet()
            session = await bus.session()
            await bus.call(
                _BUS,
                "/org/freedesktop/DBus",
                _BUS,
                "AddMatch",
                f"type='signal',sender='{_LOGIND}',interface='{_SESSION}',member='Lock',"
                f"path='{session}'",
            )
        while not _is_lock(await bus.read(), session):
            pass
    finally:
        writer.close()


def _is_lock(message: _Message, session: str) -> bool:
    wanted = {_PATH: session, _INTERFACE: _SESSION, _MEMBER: "Lock"}
    return message.kind == _SIGNAL and wanted.items() <= message.fields.items()


class _Bus:
    def __init__(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
        self._reader, self._writer = reader, writer
        self._serials = itertools.count(1)

    async def greet(self) -> None:
        self._writer.write(b"\0AUTH EXTERNAL " + str(os.getuid()).encode().hex().encode() + b"\r\n")
        if not (await self._reader.readuntil(b"\r\n")).startswith(b"OK "):
            raise ConnectionError("refused")
        self._writer.write(b"BEGIN\r\n")
        await self.call(_BUS, "/org/freedesktop/DBus", _BUS, "Hello")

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
            message = await self.read()
            if message.fields.get(_REPLY_TO) == serial:
                if message.kind != _REPLY:
                    raise ConnectionError("the bus answered with an error")
                return message

    async def read(self) -> _Message:
        start = await self._reader.readexactly(16)
        order = {ord("l"): "<", ord("B"): ">"}[start[0]]
        body, _, fields = struct.unpack(f"{order}III", start[4:])
        if max(body, fields) > _MAX_MESSAGE:
            raise ValueError("too long")
        rest = await self._reader.readexactly(_aligned(fields, 8) + body)
        return _Message(start[1], _fields(rest[:fields], order), order, rest[len(rest) - body :])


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
