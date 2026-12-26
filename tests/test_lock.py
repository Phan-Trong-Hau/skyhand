"""Noticing that the session is locked. The bus is a stand-in; nothing is ever locked here."""

import asyncio
import struct

import pytest

from skyhand import lock

SESSION = "/org/freedesktop/login1/session/_34"
LOGIND, BUS = "org.freedesktop.login1", "org.freedesktop.DBus"
OWNER = ":1.7"  # logind's unique name
GET, NAME = 2, 5  # the serials of two of the client's questions
QUESTIONS = 5


def text(value):
    return struct.pack("<I", len(value)) + value.encode() + b"\0"


def texts(*values):
    body = b""
    for value in values:
        body += bytes(-len(body) % 4) + text(value)
    return body


def message(kind, body=b"", reply_to=None, **names):
    fields = b""
    if reply_to:
        fields += bytes([5, 1, ord("u"), 0]) + struct.pack("<I", reply_to)
    codes = {"path": (1, "o"), "interface": (2, "s"), "member": (3, "s"), "sender": (7, "s")}
    for name, value in names.items():
        code, letter = codes[name]
        fields += bytes(-len(fields) % 8) + bytes([code, 1, ord(letter), 0]) + text(value)
    start = struct.pack("<4BIII", ord("l"), kind, 0, 1, len(body), 9, len(fields)) + fields
    return start + bytes(-len(start) % 8) + body


def signal(member="Lock", path=SESSION, interface=f"{LOGIND}.Session", sender=OWNER, body=b""):
    return message(4, body, path=path, interface=interface, member=member, sender=sender)


def new_owner(new, name=LOGIND, sender=BUS):
    body = texts(name, OWNER, new)
    return signal("NameOwnerChanged", "/org/freedesktop/DBus", BUS, sender, body)


def display(path=SESSION):
    return b"\4(so)\0\0\0" + text("4") + bytes(2) + text(path)


UNREADABLE = struct.pack("<4BIII", ord("l"), 4, 0, 1, 3, 9, 8) + b"\1\1x\0" + bytes(4) + b"abc"
TOO_LONG = struct.pack("<4BIII", ord("l"), 4, 0, 1, lock._MAX_MESSAGE + 1, 9, 0)
TOO_LONG += bytes(lock._MAX_MESSAGE + 1)


class FakeBus:
    def __init__(self, path):
        self.path, self.display = path, display()
        self.greeting, self.kind = b"OK 1234\r\n", 2
        self.hang_ups = 0  # so many connections end before they are answered
        self.early = b""  # comes before the last answer
        self.asked, self.connections, self.warnings = b"", 0, 0
        self.writer = None
        self.ready = asyncio.Event()

    async def warn(self):
        self.warnings += 1

    async def serve(self, reader, writer):
        self.connections += 1
        if self.connections <= self.hang_ups:
            return writer.close()
        self.writer = writer
        self.asked = await reader.readuntil(b"\r\n")
        writer.write(self.greeting)
        await reader.readuntil(b"BEGIN\r\n")
        answers = {GET: self.display, NAME: text(OWNER)}
        for serial in range(1, QUESTIONS + 1):
            start = await reader.readexactly(16)
            body, asked, fields = struct.unpack("<III", start[4:])
            assert asked == serial
            self.asked += await reader.readexactly(fields + -fields % 8 + body)
            early = self.early if serial == NAME else signal("Unlock")
            writer.write(early + message(self.kind, answers.get(serial, b""), reply_to=serial))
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
    task = asyncio.create_task(lock.until_locked(bus.warn, bus.path))
    yield task
    task.cancel()
    await asyncio.wait([task])


async def settled(bus):
    async with asyncio.timeout(2):
        await bus.ready.wait()
    await asyncio.sleep(0.01)


async def returns(watch):
    await asyncio.wait_for(asyncio.shield(watch), 2)


async def test_returns_once_the_session_is_locked(bus, watch):
    await settled(bus)
    assert not watch.done() and bus.warnings == 0
    assert b"member='Lock',path='" + SESSION.encode() in bus.asked
    bus.writer.write(signal())
    await returns(watch)


@pytest.mark.parametrize(
    "other",
    [
        signal("Unlock"),
        signal(path=SESSION + "5"),
        signal(interface="x.y"),
        signal(sender=":1.8"),
        signal(sender=LOGIND),
        message(4, path=SESSION, interface=f"{LOGIND}.Session", member="Lock"),
        message(1, path=SESSION, interface=f"{LOGIND}.Session", member="Lock", sender=OWNER),
        new_owner(":1.8", name="x.y") + signal(sender=":1.8"),
        new_owner(":1.8", sender=":1.8") + signal(sender=":1.8"),
    ],
)
async def test_nothing_else_is_a_lock_whoever_sends_it(bus, watch, other):
    await settled(bus)
    bus.writer.write(other * 3)
    await asyncio.sleep(0.02)
    assert not watch.done() and bus.connections == 1
    bus.writer.write(signal())
    await returns(watch)


async def test_logind_may_start_anew(bus, watch):
    await settled(bus)
    bus.writer.write(new_owner("") + signal(sender="") + new_owner(":1.9") + signal())
    await asyncio.sleep(0.02)
    assert not watch.done()
    bus.writer.write(signal(sender=":1.9"))
    await returns(watch)


async def test_a_lock_while_the_watch_begins_counts(bus):
    bus.early = signal()
    await asyncio.wait_for(lock.until_locked(bus.warn, bus.path), 2)
    assert bus.connections == 1


@pytest.mark.parametrize("junk", [UNREADABLE, TOO_LONG], ids=["unreadable", "too long"])
async def test_a_message_without_sense_is_skipped_by_its_length(bus, watch, junk):
    await settled(bus)
    bus.writer.write(junk * 2)
    await asyncio.sleep(0.05)
    assert not watch.done() and bus.connections == 1
    bus.writer.write(signal())
    await returns(watch)


@pytest.mark.parametrize("trouble", ["hangs up", "nonsense", "longer than there is"])
async def test_a_watch_that_is_lost_counts_as_a_lock(bus, watch, caplog, trouble):
    """A lock in the gap would never be heard of."""
    await settled(bus)
    if trouble == "nonsense":
        bus.writer.write(b"\0" * 64)
    elif trouble == "longer than there is":
        bus.writer.write(struct.pack("<4BIII", ord("l"), 4, 0, 1, 1 << 30, 9, 0))
    else:
        bus.writer.close()
    await returns(watch)
    assert "taken for a locked screen" in caplog.text and bus.connections == 1


async def test_asks_again_at_once_if_the_watch_did_not_begin(bus, monkeypatch):
    monkeypatch.setattr(lock, "_RETRY", 60)
    bus.hang_ups = 1
    watch = asyncio.create_task(lock.until_locked(bus.warn, bus.path))
    await settled(bus)
    assert bus.warnings == 0
    bus.writer.write(signal())
    await returns(watch)


@pytest.mark.parametrize("trouble", ["refused", "an error", "no session", "no bus"])
async def test_where_it_cannot_be_known_it_says_so_once_and_goes_on_trying(
    tmp_path, bus, caplog, trouble
):
    if trouble == "refused":
        bus.greeting = b"REJECTED EXTERNAL\r\n"
    elif trouble == "an error":
        bus.kind = 3
    elif trouble == "no session":
        bus.display = display("/")
    path = tmp_path / "none" if trouble == "no bus" else bus.path
    with pytest.raises(TimeoutError):
        await asyncio.wait_for(lock.until_locked(bus.warn, path), 0.1)
    assert caplog.text.count("will not be noticed") == 1 and bus.warnings == 1
    assert trouble == "no bus" or bus.connections > 2
