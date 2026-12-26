"""Noticing that the session is locked. The bus is a stand-in; nothing is ever locked here."""

import asyncio
import struct

import pytest

from skyhand import lock

SESSION = "/org/freedesktop/login1/session/_34"
HELLO, GET, MATCH = 1, 2, 3  # the serials of what the client asks


def text(value):
    return struct.pack("<I", len(value)) + value.encode() + b"\0"


def message(kind, body=b"", reply_to=None, **names):
    fields = b""
    if reply_to:
        fields += bytes([5, 1, ord("u"), 0]) + struct.pack("<I", reply_to)
    codes = {"path": (1, "o"), "interface": (2, "s"), "member": (3, "s")}
    for name, value in names.items():
        code, letter = codes[name]
        fields += bytes(-len(fields) % 8) + bytes([code, 1, ord(letter), 0]) + text(value)
    start = struct.pack("<4BIII", ord("l"), kind, 0, 1, len(body), 9, len(fields)) + fields
    return start + bytes(-len(start) % 8) + body


def signal(member="Lock", path=SESSION, interface="org.freedesktop.login1.Session"):
    return message(4, path=path, interface=interface, member=member)


def display(path=SESSION):
    return b"\4(so)\0\0\0" + text("4") + bytes(2) + text(path)


class FakeBus:
    def __init__(self, path):
        self.path, self.display = path, display()
        self.greeting, self.kind = b"OK 1234\r\n", 2
        self.asked, self.connections = b"", 0
        self.writer = None
        self.ready = asyncio.Event()

    async def serve(self, reader, writer):
        self.connections += 1
        self.writer = writer
        self.asked = await reader.readuntil(b"\r\n")
        writer.write(self.greeting)
        await reader.readuntil(b"BEGIN\r\n")
        for serial in (HELLO, GET, MATCH):
            start = await reader.readexactly(16)
            body, asked, fields = struct.unpack("<III", start[4:])
            assert asked == serial
            self.asked += await reader.readexactly(fields + -fields % 8 + body)
            answer = self.display if serial == GET else b""
            writer.write(signal("Unlock") + message(self.kind, answer, reply_to=serial))
        self.ready.set()
        await reader.read()
        writer.close()


@pytest.fixture
async def bus(tmp_path, monkeypatch):
    monkeypatch.setattr(lock, "_RETRY", 0.01)
    fake = FakeBus(tmp_path / "bus")
    server = await asyncio.start_unix_server(fake.serve, fake.path)
    yield fake
    server.close()


@pytest.fixture
async def watch(bus):
    task = asyncio.create_task(lock.until_locked(bus.path))
    yield task
    task.cancel()
    await asyncio.wait([task])


async def settled(bus):
    async with asyncio.timeout(2):
        await bus.ready.wait()
    await asyncio.sleep(0.01)


async def test_returns_once_the_session_is_locked(bus, watch):
    await settled(bus)
    assert not watch.done()
    assert b"member='Lock',path='" + SESSION.encode() in bus.asked
    bus.writer.write(signal())
    await asyncio.wait_for(asyncio.shield(watch), 2)


@pytest.mark.parametrize(
    "other",
    [signal("Unlock"), signal(path=SESSION + "5"), signal(interface="x.y"), message(1)],
)
async def test_nothing_else_is_a_lock(bus, watch, other):
    await settled(bus)
    bus.writer.write(other * 3)
    await asyncio.sleep(0.02)
    assert not watch.done() and bus.connections == 1


@pytest.mark.parametrize("trouble", ["hangs up", "nonsense", "too long"])
async def test_a_lost_bus_is_not_a_lock_and_is_asked_again(bus, watch, trouble):
    await settled(bus)
    bus.ready.clear()
    if trouble == "nonsense":
        bus.writer.write(b"\0" * 64)
    elif trouble == "too long":
        bus.writer.write(struct.pack("<4BIII", ord("l"), 4, 0, 1, 1 << 30, 9, 0))
    else:
        bus.writer.close()
    await settled(bus)
    assert not watch.done() and bus.connections == 2
    bus.writer.write(signal())
    await asyncio.wait_for(asyncio.shield(watch), 2)


@pytest.mark.parametrize("trouble", ["refused", "an error", "no session", "no bus"])
async def test_where_it_cannot_be_known_it_waits_and_says_so_once(tmp_path, bus, caplog, trouble):
    if trouble == "refused":
        bus.greeting = b"REJECTED EXTERNAL\r\n"
    elif trouble == "an error":
        bus.kind = 3
    elif trouble == "no session":
        bus.display = display("/")
    path = tmp_path / "none" if trouble == "no bus" else bus.path
    with pytest.raises(TimeoutError):
        await asyncio.wait_for(lock.until_locked(path), 0.1)
    assert caplog.text.count("will not be noticed") == 1
    assert trouble == "no bus" or bus.connections > 1
