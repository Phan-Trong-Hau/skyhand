import asyncio
import json
import logging
import os
import signal
import socket
import time
from contextlib import asynccontextmanager, contextmanager

import pytest
import uvicorn
from evdev.uinput import UInputError
from fakes import FakeWindows
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect
from test_live import FakeConnect, FakeSession, calls
from test_screen import FakeScreen
from websockets.asyncio.client import connect
from websockets.exceptions import ConnectionClosed, InvalidStatus

from skyhand import __main__ as entry
from skyhand import protocol, server
from skyhand.config import ApiKey, Idle, Settings
from skyhand.frames import SIZE
from skyhand.language import Language
from skyhand.live import LiveBridge
from skyhand.lock import until_locked
from skyhand.safety import Guard

TOKEN = "s3cret-token"
KEY = "AIza-very-secret-key"
HOST = "127.0.0.1:8765"
ORIGIN = f"http://{HOST}"
BASE = f"http://{HOST}"
JPEG = b"\xff\xd8\xff\xe0frame"
MIB = 1 << 20


class FakeBridge:
    def __init__(self, emit):
        self.emit = emit
        self.chunks, self.frames, self.confirms, self.texts = [], [], [], []
        self.mic_allowed = self.raise_allowed = True
        self.acting = False
        self.guard: Guard | None = None  # set by Rig
        self.sends_pictures = False
        self.screen = None  # the monitor worked on, if there are several
        self.overviews = []  # with the number of frames before each
        self.closed = self.running = False
        self.outbound: list = []  # emitted when an audio chunk b"go" arrives
        self.done = asyncio.Event()
        self.handed_over = 0

    def hand_over(self):
        self.handed_over += 1

    async def run(self):
        self.running = True
        await self.done.wait()

    async def audio(self, chunk):
        self.chunks.append(chunk)
        if chunk == b"go":
            for item in self.outbound:
                await self.emit(item)

    def may_change_mic(self):
        return self.mic_allowed

    def set_level(self, level):
        if not self.raise_allowed:
            return False
        self.guard.level = level
        return True

    def may_be_the_model(self):
        return self.acting

    def overview(self, pixels):
        self.overviews.append((pixels, len(self.frames)))

    async def which_screen(self):
        return self.screen

    async def frame(self, jpeg, grabbed_at=None, screen=None):
        self.frames.append(jpeg)

    def confirm(self, id, allow):
        self.confirms.append((id, allow))

    async def text(self, value):
        self.texts.append(value)

    async def close(self):
        self.closed = True
        self.done.set()


class Rig:
    def __init__(
        self,
        static_dir=None,
        port=8765,
        make=FakeBridge,
        settings_file=None,
        open_screen=None,
        language=None,
    ):
        self.guard = Guard()
        self.bridges: list[FakeBridge] = []
        self.make = make
        settings = Settings(api_key=KEY, port=port)
        self.app = server.create_app(
            settings,
            self.guard,
            self.factory,
            TOKEN,
            static_dir,
            settings_file=settings_file,
            open_screen=open_screen,
            language=language,
        )

    def factory(self, emit):
        self.bridges.append(self.make(emit))
        self.bridge.guard = self.guard
        return self.bridge

    @property
    def bridge(self):
        return self.bridges[-1]


@pytest.fixture
def app_rig():
    return Rig()


@pytest.fixture
def client(app_rig):
    with TestClient(app_rig.app, base_url=BASE) as client:
        yield client


def headers(host=HOST, origin=ORIGIN):
    given = {"host": host, "origin": origin}
    return {name: value for name, value in given.items() if value is not None}


def ws(client, token=TOKEN, **kwargs):
    url = "/ws" if token is None else f"/ws?token={token}"
    return client.websocket_connect(url, headers=headers(**kwargs))


def refused(client, url, sent_headers):
    with (
        pytest.raises(WebSocketDisconnect) as closed,
        client.websocket_connect(url, headers=sent_headers),
    ):
        pass
    return closed.value.code


def sync(sock):
    """Round-trip so everything sent before has been handled."""
    sock.send_text('{"type":"stop"}')
    assert sock.receive_json() == protocol.armed(False)


def arm(sock):
    sock.send_text('{"type":"arm"}')
    assert sock.receive_json() == protocol.armed(True)


# --- who may connect ---


@pytest.mark.parametrize(
    "query",
    [
        "",
        "?token=",
        "?token=wrong",
        f"?token={TOKEN}x",
        "?token=%C3%A9",
        f"?token={TOKEN}&token={TOKEN}",
        f"?token=x&token={TOKEN}",
        f"?TOKEN={TOKEN}",
    ],
)
def test_ws_rejects_missing_or_wrong_token(app_rig, client, query):
    assert refused(client, "/ws" + query, headers()) == 1008
    assert app_rig.bridges == []


@pytest.mark.parametrize(
    "origin",
    [
        None,
        "",
        "null",
        "http://evil.example",
        "https://127.0.0.1:8765",
        "http://127.0.0.1",
        "http://127.0.0.1:8766",
        "http://127.0.0.1:8765/",
        "http://127.0.0.1:8765.evil.com",
        "http://[::1]:8765",
        "http://0.0.0.0:8765",
        "HTTP://127.0.0.1:8765",
        "file://",
    ],
)
def test_ws_rejects_foreign_origin(app_rig, client, origin):
    assert refused(client, f"/ws?token={TOKEN}", headers(origin=origin)) == 1008
    assert app_rig.bridges == []


@pytest.mark.parametrize(
    "host",
    [
        "",
        "evil.example",
        "evil.example:8765",
        "127.0.0.1",
        "localhost",
        "127.0.0.1:80",
        "[::1]:8765",
        "0.0.0.0:8765",
        "localhost.:8765",
        "LOCALHOST:8765",
        "127.1:8765",
        "127.0.0.1:8765@evil.example",
        "192.168.1.5:8765",
    ],
)
def test_rejects_foreign_host(app_rig, client, host):
    for response in (
        client.get("/", headers={"host": host}),
        client.post("/api/stop", headers={"host": host}),
    ):
        assert response.status_code == 400
        assert response.headers["x-frame-options"] == "DENY"
    assert refused(client, f"/ws?token={TOKEN}", headers(host=host)) == 1008
    assert app_rig.bridges == []


def test_localhost_is_accepted(client):
    with ws(client, host="localhost:8765", origin="http://localhost:8765") as sock:
        arm(sock)


@pytest.mark.parametrize("name", ["host", "origin"])
async def test_rejects_repeated_headers(app_rig, name):
    pairs = [(b"host", HOST.encode()), (b"origin", ORIGIN.encode())]
    pairs.append((name.encode(), b"http://evil.example"))
    sent = await drive(app_rig.app, pairs, [{"type": "websocket.connect"}])
    assert sent == [{"type": "websocket.close", "code": 1008, "reason": ""}]


def test_empty_token_is_refused_at_startup():
    with pytest.raises(ValueError):
        server.create_app(Settings(api_key=KEY), Guard(), FakeBridge, "", None)


def test_second_client_rejected(app_rig, client):
    with ws(client) as first:
        arm(first)
        with ws(client) as second:
            with pytest.raises(WebSocketDisconnect) as closed:
                second.receive_text()
            assert closed.value.code == 1013
        assert app_rig.guard.armed and len(app_rig.bridges) == 1
        assert not app_rig.bridge.closed
        # a stranger is told nothing about whether the slot is taken
        assert refused(client, "/ws?token=wrong", headers()) == 1008
        sync(first)


def test_slot_is_free_after_disconnect(app_rig, client):
    with ws(client) as sock:
        arm(sock)
    with ws(client) as sock:
        arm(sock)
    assert len(app_rig.bridges) == 2 and app_rig.bridges[0].closed


def test_failing_bridge_factory_frees_the_slot(app_rig, client):
    def broken(emit):
        raise RuntimeError(KEY)

    app_rig.make = broken
    with ws(client) as sock, pytest.raises(WebSocketDisconnect) as closed:
        sock.receive_text()
    assert closed.value.code == 1011
    app_rig.make = FakeBridge
    with ws(client) as sock:
        arm(sock)


# --- inbound messages ---


def test_tagged_binary_routed(app_rig, client):
    with ws(client) as sock:
        sock.send_bytes(b"\x01\x00\x01\x02\x03")
        sock.send_bytes(b"\x02" + JPEG)
        sync(sock)
        assert app_rig.bridge.chunks == [b"\x00\x01\x02\x03"]
        assert app_rig.bridge.frames == [JPEG]


def test_overview_is_passed_on_before_its_frame(app_rig, client):
    with ws(client) as sock:
        sock.send_bytes(b"\x03" + bytes(SIZE))
        sock.send_bytes(b"\x02" + JPEG)
        sync(sock)
        assert app_rig.bridge.overviews == [(bytes(SIZE), 0)]


@pytest.mark.parametrize(
    "message",
    [
        b"",
        b"\x01",
        b"\x02",
        b"\x00ab",
        b"\x03ab",
        b"\x01abc",  # half a sample
        b"\x01" + bytes(server._MAX_AUDIO + 2),
        b"\x02not a jpeg",
        b"\x02\x89PNG\r\n",
        b"\x02\xff\xd8",
    ],
)
def test_bad_binary_ignored(app_rig, client, message):
    with ws(client) as sock:
        sock.send_bytes(message)
        sync(sock)
        assert app_rig.bridge.chunks == [] and app_rig.bridge.frames == []
        assert app_rig.bridge.overviews == []


@pytest.mark.parametrize("on", [True, False])
@pytest.mark.parametrize("allowed", [True, False])
def test_the_bridge_judges_the_microphone_switch(app_rig, client, on, allowed):
    with ws(client) as sock:
        app_rig.bridge.mic_allowed = allowed
        sock.send_json({"type": "mic", "on": on})
        answer = protocol.mic_answer(on, allowed)
        assert sock.receive_json() == answer
        assert answer == {"type": "mic_answer", "on": on, "allowed": allowed}


@pytest.mark.parametrize("on", [True, False])
@pytest.mark.parametrize("allowed", [True, False])
def test_the_bridge_judges_the_speaker_switch(app_rig, client, on, allowed):
    with ws(client) as sock:
        app_rig.bridge.mic_allowed = allowed  # the same rule
        sock.send_json({"type": "speaker", "on": on})
        assert sock.receive_json() == {"type": "speaker_answer", "on": on, "allowed": allowed}


def level(client, value=None, token=TOKEN, **extra):
    """Ask for the permission level, or for another one."""
    sent = {"host": HOST, **({} if token is None else {"x-skyhand-token": token}), **extra}
    if value is None:
        return client.get("/api/level", headers=sent)
    return client.put("/api/level", headers=sent, json={"level": value})


@pytest.fixture
def saved(tmp_path):
    return tmp_path / "skyhand" / "settings.json"


@pytest.fixture
def kept(saved):
    """A server that keeps its settings, and a client of it."""
    rig = Rig(settings_file=saved)
    with TestClient(rig.app, base_url=BASE) as client:
        yield rig, client


def test_level_is_kept_for_the_next_start(kept, saved):
    rig, client = kept
    assert level(client).json() == {"level": "needed", "stops": 0}
    for value in ("full", "ask", "full"):
        assert level(client, value).json() == {"level": value, "saved": True}
        assert level(client).json()["level"] == value and rig.guard.level == value
    again = Rig(settings_file=saved)
    assert again.guard.level == "full"
    saved.write_text("{")
    assert Rig(settings_file=saved).guard.level == "ask"


def test_level_that_cannot_be_saved_holds_for_now(kept, saved):
    rig, client = kept
    saved.parent.write_text("in the way")
    assert level(client, "full").json() == {"level": "full", "saved": False}
    assert rig.guard.level == "full"


@pytest.mark.parametrize(
    "token,extra,status",
    [
        (None, {}, 401),
        ("wrong", {}, 401),
        (TOKEN, {"origin": "https://evil.example"}, 403),
        (TOKEN, {"host": "evil.example"}, 400),
    ],
)
def test_level_is_only_for_the_page(kept, token, extra, status):
    rig, client = kept
    assert level(client, token=token, **extra).status_code == status
    assert level(client, "full", token=token, **extra).status_code == status
    assert rig.guard.level == "needed"


@pytest.mark.parametrize(
    "body",
    [
        b"",
        b"full",
        b"[]",
        b"{}",
        b'{"level":"FULL"}',
        b'{"level":["full"]}',
        b'{"level":"full","x":1}',
        b"[" * 9999,
        b"\xff",
    ],
)
def test_bad_level_is_refused(kept, body):
    rig, client = kept
    sent = {"host": HOST, "x-skyhand-token": TOKEN}
    assert client.put("/api/level", headers=sent, content=body).status_code == 400
    assert rig.guard.level == "needed"


def language(client, value=None, token=TOKEN, **extra):
    sent = {"host": HOST, **({} if token is None else {"x-skyhand-token": token}), **extra}
    if value is None:
        return client.get("/api/language", headers=sent)
    return client.post("/api/language", headers=sent, json={"language": value})


@pytest.fixture
def chosen(tmp_path):
    return Language(tmp_path / "skyhand" / "language")


@pytest.fixture
def speaking(chosen):
    """A server that keeps the language, and a client of it."""
    rig = Rig(language=chosen)
    with TestClient(rig.app, base_url=BASE) as client:
        yield rig, client


def test_language_is_english_until_changed_and_then_kept(speaking, chosen, tmp_path):
    client = speaking[1]
    assert language(client).json() == {"language": "en"}
    for value in ("vi", "en", "vi"):
        answer = language(client, value)
        assert answer.status_code == 200 and answer.json() == {"language": value}
        assert language(client).json() == {"language": value}
        assert chosen.value == Language(tmp_path / "skyhand" / "language").value == value


@pytest.mark.parametrize(
    "token,extra,status",
    [
        (None, {}, 401),
        ("wrong", {}, 401),
        (TOKEN, {"origin": "https://evil.example"}, 403),
        (TOKEN, {"host": "evil.example"}, 400),
    ],
)
def test_language_is_only_for_the_page(speaking, chosen, token, extra, status):
    client = speaking[1]
    assert language(client, token=token, **extra).status_code == status
    assert language(client, "vi", token=token, **extra).status_code == status
    assert chosen.value == "en"


@pytest.mark.parametrize(
    "body",
    [b"", b"vi", b"[]", b"{}", b'{"language":"fr"}', b'{"language":["vi"]}', b'{"language":"VI"}'],
)
def test_bad_language_is_refused(speaking, chosen, body):
    answer = speaking[1].post("/api/language", headers=AUTH, content=body)
    assert answer.status_code == 400 and chosen.value == "en"


def test_language_stays_while_a_session_runs(speaking, chosen):
    """Its words approve, so they may not change under the user, or by the model's click."""
    rig, client = speaking
    with ws(client):
        assert language(client, "vi").status_code == 409
        assert language(client).json() == {"language": "en"}
    while not rig.bridge.closed:
        time.sleep(0.01)
    until_free(client)
    assert language(client, "vi").status_code == 200


def until_free(client):
    deadline = time.monotonic() + 5
    while language(client, "en").status_code == 409:
        assert time.monotonic() < deadline
        time.sleep(0.01)


def test_language_that_cannot_be_saved_is_not_used(speaking, chosen, tmp_path):
    (tmp_path / "skyhand").write_text("in the way")
    assert language(speaking[1], "vi").status_code == 503
    assert chosen.value == "en"


def test_the_page_that_stands_in_is_in_the_chosen_language(speaking):
    client = speaking[1]
    assert "not built yet" in client.get("/").text
    language(client, "vi")
    assert "chưa được dựng" in client.get("/").text


def begin(client):
    """What the page reads when the user presses Start."""
    return client.get("/api/level", headers={"host": HOST, "x-skyhand-token": TOKEN}).json()[
        "stops"
    ]


def arm_itself(sock, stops):
    sock.send_json({"type": "arm", "stops": stops})
    return sock.receive_json()


def test_full_control_turns_on_by_itself(kept):
    client = kept[1]
    level(client, "full")
    with ws(client) as sock:  # its own end is no STOP
        arm(sock)
    stops = begin(client)
    with ws(client) as sock:
        assert arm_itself(sock, stops) == protocol.armed(True)


def shortcut(client, sock):
    client.post("/api/stop", headers={"host": HOST})
    if sock:
        sock.receive_json()


@pytest.mark.parametrize("when", ["before the socket", "before the connection", "by the page"])
def test_control_does_not_turn_on_by_itself_after_a_stop(kept, when):
    rig, client = kept
    level(client, "full")
    stops = begin(client)
    if when == "before the socket":
        shortcut(client, None)
    with ws(client) as sock:
        if when == "before the connection":
            shortcut(client, sock)
        elif when == "by the page":
            assert arm_itself(sock, stops) == protocol.armed(True)
            sync(sock)
        assert arm_itself(sock, stops) == protocol.armed(False)
        assert not rig.guard.armed
        arm(sock)  # the user still can


@pytest.mark.parametrize("value", ["ask", "needed"])
def test_control_turns_on_by_itself_only_in_full(kept, value):
    client = kept[1]
    level(client, value)
    with ws(client) as sock:
        assert arm_itself(sock, begin(client)) == protocol.armed(False)


@pytest.mark.parametrize("stops", [None, True, "0", 0.0, [0]])
def test_bad_automatic_arm_is_ignored(kept, stops):
    rig, client = kept
    level(client, "full")
    with ws(client) as sock:
        sock.send_json({"type": "arm", "stops": stops})
        sync(sock)
        assert not rig.guard.armed


def test_the_users_new_level_starts_a_new_count_of_actions(kept, monkeypatch):
    rig, client = kept
    monkeypatch.setattr(server, "_QUIET", 0)
    level(client, "full")
    rig.guard.arm()
    for _ in range(50):
        assert rig.guard.check_action() is None
    level(client, "needed")
    assert rig.guard.check_action() is None


def test_the_bridge_judges_the_level_in_a_session(kept, saved):
    rig, client = kept
    with ws(client) as sock:
        sync(sock)
        rig.bridge.raise_allowed = False
        refused = level(client, "full")
        assert (refused.status_code, refused.json()) == (409, {"ok": False})
        assert rig.guard.level == "needed" and not saved.exists()
        rig.bridge.raise_allowed = True
        assert level(client, "full").status_code == 200
        assert sock.receive_json() == {"type": "level", "level": "full"}
    assert rig.guard.level == "full"  # and it outlives the session
    with ws(client) as sock:
        sync(sock)
        assert rig.guard.level == "full"


def test_level_cannot_rise_just_after_a_session(kept, monkeypatch):
    """The last click of the model may have landed on the page."""
    client = kept[1]
    with ws(client) as sock:
        sync(sock)
    assert level(client, "full").status_code == 409
    assert level(client, "ask").status_code == 200
    monkeypatch.setattr(server, "_QUIET", 0)
    with ws(client) as sock:
        sync(sock)
    assert level(client, "full").status_code == 200


def test_level_cannot_rise_while_armed(kept):
    rig, client = kept
    rig.guard.arm()
    assert level(client, "full").status_code == 409
    assert level(client, "ask").status_code == 200


def test_pause_and_resume(app_rig, client):
    def told(kind):
        sock.send_json({"type": kind})
        return sock.receive_json()["value"]

    with ws(client) as sock:
        assert told("pause") is False and told("resume") is False  # it was off
        arm(sock)
        assert told("pause") is False and told("resume") is True
        assert told("pause") is False
        assert client.post("/api/stop", headers={"host": HOST}).json() == {"ok": True}
        assert sock.receive_json() == protocol.armed(False)
        assert told("resume") is False and not app_rig.guard.armed


def test_paused_control_does_not_come_back_once_the_bridge_has_ended(app_rig, client):
    with ws(client) as sock:
        arm(sock)
        sock.send_json({"type": "pause"})
        sock.receive_json()
        app_rig.guard.generation -= 1  # as if ending the bridge had not stopped it as well
        client.portal.call(app_rig.bridge.done.set)
        assert sock.receive_json() == protocol.armed(False)
        sock.send_json({"type": "resume"})
        assert sock.receive_json() == protocol.armed(False)


def test_confirm_routed(app_rig, client):
    with ws(client) as sock:
        sock.send_text('{"type":"confirm","id":"c1","allow":true}')
        sock.send_text('{"type":"confirm","id":"c2","allow":false}')
        sync(sock)
        assert app_rig.bridge.confirms == [("c1", True), ("c2", False)]


@pytest.mark.parametrize("value", ["mở", " a\n", "x" * 2000, "ở" * 2000, "\U0001f600" * 2000])
@pytest.mark.parametrize("ascii", [True, False])
def test_typed_message_routed(app_rig, client, value, ascii):
    with ws(client) as sock:
        sock.send_text(json.dumps({"type": "text", "text": value}, ensure_ascii=ascii))
        sync(sock)
        assert app_rig.bridge.texts == [value]


@pytest.mark.parametrize(
    "text",
    [
        "",
        "x",
        "null",
        "1",
        '"arm"',
        "[]",
        '["arm"]',
        "{}",
        '{"type":1}',
        '{"type":["arm"]}',
        '{"type":"ARM"}',
        '{"type":"armed","value":true}',
        '{"type":"arm","x":1}',
        '{"type":"confirm"}',
        '{"type":"confirm","id":"c"}',
        '{"type":"confirm","id":1,"allow":true}',
        '{"type":"confirm","id":null,"allow":true}',
        '{"type":"confirm","id":"c","allow":"true"}',
        '{"type":"confirm","id":"c","allow":1}',
        '{"type":"confirm","id":"c","allow":true,"x":1}',
        '{"type":"mic"}',
        '{"type":"mic","on":1}',
        '{"type":"mic","on":true,"x":1}',
        '{"type":"level","level":"full"}',
        '{"type":"pause","x":1}',
        '{"type":"resume","x":1}',
        '{"type":"text"}',
        '{"type":"text","text":""}',
        '{"type":"text","text":" \\n"}',
        '{"type":"text","text":1}',
        '{"type":"text","text":null}',
        '{"type":"text","text":["a"]}',
        '{"type":"text","text":"a","x":1}',
        '{"type":"text","text":"\\ud800"}',
        json.dumps({"type": "text", "text": "x" * 2001}),
        "[" * 4000,
        "[" * 20_000,
        "[" * 500_000,
        '{"type":"arm"}' + " " * 5000,
    ],
)
def test_bad_text_ignored(app_rig, client, text):
    with ws(client) as sock:
        sock.send_text(text)
        sync(sock)  # the first reply is to the stop, so nothing answered the text
        assert not app_rig.guard.armed
        assert app_rig.bridge.confirms == [] and app_rig.bridge.texts == []


def test_arm_stop_roundtrip(app_rig, client):
    with ws(client) as sock:
        arm(sock)
        assert app_rig.guard.armed
        generation = app_rig.guard.generation
        sync(sock)
        assert not app_rig.guard.armed and app_rig.guard.generation > generation


@pytest.mark.parametrize(
    "message",
    [
        {"bytes": b"\x01" + bytes(MIB)},
        {"text": "x" * (MIB + 1)},
        {"text": "é" * (MIB // 2 + 1)},
    ],
)
def test_oversize_closed(app_rig, client, message):
    with ws(client) as sock:
        arm(sock)
        sock.send({"type": "websocket.receive", **message})
        with pytest.raises(WebSocketDisconnect) as closed:
            sock.receive_text()
        assert closed.value.code == 1009
        assert not app_rig.guard.armed and app_rig.bridge.closed
        assert app_rig.bridge.chunks == []


# --- outbound ---


def test_emit_reaches_browser(app_rig, client):
    events = [
        protocol.transcript("model", "xin chào \ud800"),
        protocol.confirm_request("c", "press_keys", {"keys": ["enter"]}, "5", True),
    ]
    with ws(client) as sock:
        sync(sock)
        app_rig.bridge.outbound = [b"pcm!", *events]
        sock.send_bytes(b"\x01go")
        assert sock.receive_bytes() == b"pcm!"
        assert [sock.receive_json() for _ in events] == events


async def test_queue_drops_oldest_audio_and_never_events():
    queue = server._Client(Guard())
    for n in range(server._MAX_QUEUE):
        await queue.emit(bytes([n]))
    await queue.emit(protocol.turn_complete())
    await queue.emit(b"new")
    items = list(queue.outbox)
    assert len(items) == server._MAX_QUEUE == 200
    assert items[0] == bytes([2]) and items[-1] == b"new"
    assert json.loads(items[-2]) == protocol.turn_complete()


async def test_queue_of_only_events_drops_audio_then_fails_safe():
    guard = Guard()
    guard.arm()
    queue = server._Client(guard)
    for _ in range(server._MAX_QUEUE):
        await queue.emit(protocol.turn_complete())
    await queue.emit(b"audio")
    assert len(queue.outbox) == server._MAX_QUEUE and b"audio" not in queue.outbox
    assert guard.armed and not queue.failed.is_set()
    await queue.emit(protocol.turn_complete())
    assert not guard.armed and queue.failed.is_set()
    await queue.emit(protocol.turn_complete())
    assert len(queue.outbox) <= server._MAX_QUEUE


async def drive(app, pairs, incoming, send=None, query=f"token={TOKEN}"):
    """Run one websocket connection against the app; returns what it sent."""
    scope = {
        "type": "websocket",
        "path": "/ws",
        "raw_path": b"/ws",
        "root_path": "",
        "scheme": "ws",
        "query_string": query.encode(),
        "headers": pairs,
        "subprotocols": [],
    }
    queue: asyncio.Queue = asyncio.Queue()
    for message in incoming:
        queue.put_nowait(message)
    sent = []

    async def record(message):
        sent.append(message)
        if send:
            await send(message)

    await asyncio.wait_for(app(scope, queue.get, record), 5)
    return sent


GOOD = [(b"host", HOST.encode()), (b"origin", ORIGIN.encode())]


async def stalled(message):
    if message["type"] == "websocket.send" or message["type"] == "websocket.close":
        await asyncio.Event().wait()


async def test_emit_never_blocks_and_a_stalled_client_is_dropped(app_rig, monkeypatch):
    monkeypatch.setattr(server, "_CLOSE_TIMEOUT", 0.05)

    class Flood(FakeBridge):
        async def run(self):
            app_rig.guard.arm()
            await asyncio.sleep(0.05)
            async with asyncio.timeout(1):  # a blocking emit would hang here
                for _ in range(500):
                    await self.emit(protocol.turn_complete())
            await self.done.wait()

    app_rig.make = Flood
    await drive(app_rig.app, GOOD, [{"type": "websocket.connect"}], send=stalled)
    assert not app_rig.guard.armed and app_rig.bridge.closed


async def test_send_timeout_drops_the_client(app_rig, monkeypatch):
    monkeypatch.setattr(server, "_SEND_TIMEOUT", 0.05)
    monkeypatch.setattr(server, "_CLOSE_TIMEOUT", 0.05)

    class Talk(FakeBridge):
        async def run(self):
            app_rig.guard.arm()
            await self.emit(b"pcm!")
            await self.done.wait()

    app_rig.make = Talk
    await drive(app_rig.app, GOOD, [{"type": "websocket.connect"}], send=stalled)
    assert not app_rig.guard.armed and app_rig.bridge.closed


async def test_a_hung_bridge_close_does_not_hold_the_slot(app_rig, monkeypatch):
    monkeypatch.setattr(server, "_TEARDOWN_TIMEOUT", 0.05)

    class Hung(FakeBridge):
        async def close(self):
            await asyncio.Event().wait()

    app_rig.make = Hung
    gone = [{"type": "websocket.connect"}, {"type": "websocket.disconnect", "code": 1001}]
    await drive(app_rig.app, GOOD, gone)
    app_rig.make = FakeBridge
    sent = await drive(app_rig.app, GOOD, gone)
    assert next(m["type"] for m in sent) == "websocket.accept" and len(app_rig.bridges) == 2


async def test_cancelled_handler_still_disarms(app_rig):
    async def hold():
        await drive(app_rig.app, GOOD, [{"type": "websocket.connect"}])

    task = asyncio.create_task(hold())
    await asyncio.sleep(0.05)
    app_rig.guard.arm()
    task.cancel()
    await asyncio.wait([task])
    assert not app_rig.guard.armed and app_rig.bridge.closed


@pytest.mark.parametrize("failure", [None, RuntimeError(KEY)])
def test_dead_bridge_disarms_and_cannot_be_armed(app_rig, client, failure):
    class Dies(FakeBridge):
        async def run(self):
            app_rig.guard.arm()
            if failure:
                raise failure

    app_rig.make = Dies
    with ws(client) as sock:
        if failure:
            assert sock.receive_json() == protocol.status("error", "RuntimeError")
        assert sock.receive_json() == protocol.armed(False)
        sock.send_text('{"type":"arm"}')
        assert sock.receive_json() == protocol.armed(False)
        assert not app_rig.guard.armed


# --- stop, disconnect, static files, headers ---


def test_stop_endpoint_disarms_and_notifies(app_rig, client):
    with ws(client) as sock:
        arm(sock)
        response = client.post("/api/stop")
        assert response.json() == {"ok": True}
        assert sock.receive_json() == protocol.armed(False)
        assert not app_rig.guard.armed


def test_stop_endpoint_without_a_client(app_rig, client):
    app_rig.guard.arm()
    assert client.post("/api/stop").json() == {"ok": True}
    assert not app_rig.guard.armed
    app_rig.guard.arm()
    assert client.get("/api/stop").status_code in (404, 405)
    assert app_rig.guard.armed


@pytest.mark.parametrize(
    "origin", ["http://evil.example", "null", "", "https://127.0.0.1:8765", "http://127.0.0.1:1"]
)
def test_stop_endpoint_rejects_a_foreign_origin(app_rig, client, origin):
    app_rig.guard.arm()
    assert client.post("/api/stop", headers={"origin": origin}).status_code == 403
    assert app_rig.guard.armed


@pytest.mark.parametrize("origin", [ORIGIN, "http://localhost:8765"])
def test_stop_endpoint_accepts_our_origin(app_rig, client, origin):
    app_rig.guard.arm()
    assert client.post("/api/stop", headers={"origin": origin}).status_code == 200
    assert not app_rig.guard.armed


def test_disconnect_disarms_and_closes(app_rig, client):
    with ws(client) as sock:
        arm(sock)
        bridge = app_rig.bridge
        assert bridge.running
    assert not app_rig.guard.armed and bridge.closed


def test_csp_header(client):
    for response in (client.get("/"), client.get("/nope"), client.post("/api/stop")):
        policy = response.headers["content-security-policy"]
        directives = dict(part.strip().split(" ", 1) for part in policy.split(";"))
        assert directives == {
            "default-src": "'self'",
            "style-src": "'self' 'unsafe-inline'",
            "img-src": "'self' data: blob:",
            "connect-src": "'self' ws://127.0.0.1:8765 ws://localhost:8765",
            "frame-ancestors": "'none'",
            "object-src": "'none'",
            "base-uri": "'none'",
            "worker-src": "'self' blob:",
        }
        assert response.headers["x-content-type-options"] == "nosniff"
        assert response.headers["referrer-policy"] == "no-referrer"
        assert response.headers["x-frame-options"] == "DENY"


@pytest.mark.parametrize("path", ["/docs", "/redoc", "/openapi.json"])
def test_no_api_docs(client, path):
    assert client.get(path).status_code == 404


def test_placeholder_without_a_build(tmp_path):
    for static_dir in (None, tmp_path / "missing", tmp_path):
        with TestClient(Rig(static_dir).app, base_url=BASE) as client:
            response = client.get("/")
            assert response.status_code == 200 and "npm run build" in response.text


@pytest.fixture
def dist(tmp_path):
    (tmp_path / "secret").write_text("TOPSECRET")
    built = tmp_path / "dist"
    (built / "assets").mkdir(parents=True)
    (built / "index.html").write_text("<p>app</p>")
    (built / "assets" / "a.js").write_text("js()")
    (built / "leak").symlink_to(tmp_path / "secret")
    (built / "up").symlink_to(tmp_path)
    return built


def test_serves_the_build(dist):
    with TestClient(Rig(dist).app, base_url=BASE) as client:
        assert client.get("/").text == "<p>app</p>"
        response = client.get("/assets/a.js")
        assert response.text == "js()"
        assert response.headers["x-content-type-options"] == "nosniff"


def test_real_bridge_over_the_socket(rig):
    session = FakeSession()
    guard = Guard()
    app = server.create_app(
        Settings(api_key=KEY),
        guard,
        lambda emit: LiveBridge(FakeConnect(session), rig.desktop, guard, emit),
        TOKEN,
        None,
    )
    with TestClient(app, base_url=BASE) as client:
        with ws(client) as sock:
            assert sock.receive_json() == protocol.status("connecting")
            assert sock.receive_json() == protocol.status("connected")
            arm(sock)
            client.portal.call(session.say, calls(("c1", "press_keys", {"keys": ["enter"]})))
            assert sock.receive_json()["type"] == "confirm_request"
            sock.send_text('{"type":"confirm","id":"c1","allow":false}')
            assert sock.receive_json() == protocol.confirm_closed("c1", False)
            assert sock.receive_json()["result"] == {"error": "user did not approve"}
        with ws(client) as sock:  # the slot is free once the first bridge is down
            assert sock.receive_json() == protocol.status("connecting")
    assert not guard.armed and rig.log == []


# --- a real server on loopback ---


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


@asynccontextmanager
async def serving(static_dir=None):
    port = free_port()
    rig = Rig(static_dir, port=port)
    options = entry.server_options(Settings(api_key=KEY, port=port))
    uv = uvicorn.Server(uvicorn.Config(rig.app, **options))
    task = asyncio.create_task(uv.serve())
    try:
        async with asyncio.timeout(5):
            while not uv.started:
                await asyncio.sleep(0.01)
        rig.port = port
        rig.url = f"ws://127.0.0.1:{port}/ws?token={TOKEN}"
        rig.origin = f"http://127.0.0.1:{port}"
        yield rig
    finally:
        uv.should_exit = True
        await asyncio.wait_for(task, 10)


async def raw_http(port, request: bytes) -> bytes:
    reader, writer = await asyncio.open_connection("127.0.0.1", port)
    writer.write(request)
    await writer.drain()
    reply = await asyncio.wait_for(reader.read(), 5)
    writer.close()
    return reply


@pytest.mark.parametrize(
    "path",
    [
        "/../secret",
        "/..%2fsecret",
        "/%2e%2e/secret",
        "/%2e%2e%2fsecret",
        "/assets/../../secret",
        "/assets/%2e%2e/%2e%2e/secret",
        "/..%5csecret",
        "//etc/passwd",
        "/%2fetc%2fpasswd",
        "/leak",
        "/up/secret",
        "/secret%00",
        "/" + "a" * 5000,
        "/%c0%ae%c0%ae/secret",
    ],
)
async def test_static_files_cannot_escape(dist, path):
    async with serving(dist) as rig:
        reply = await raw_http(
            rig.port,
            (
                f"GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{rig.port}\r\nConnection: close\r\n\r\n"
            ).encode(),
        )
    assert b"TOPSECRET" not in reply and b"root:" not in reply
    assert reply.split()[1] in (b"404", b"400")


async def test_real_server_refuses_without_upgrading():
    async with serving() as rig:
        for url, origin in ((rig.url, "http://evil.example"), (rig.url + "x", rig.origin)):
            with pytest.raises(InvalidStatus) as refusal:
                async with connect(url, origin=origin):
                    pass
            assert refusal.value.response.status_code == 403
        with pytest.raises(InvalidStatus):  # a rebound name, whatever it resolves to
            async with connect(
                rig.url.replace("127.0.0.1", "evil.example"),
                origin=rig.origin,
                host="127.0.0.1",
                port=rig.port,
            ):
                pass
        reply = await raw_http(rig.port, b"GET / HTTP/1.0\r\n\r\n")  # no Host at all
        assert reply.split()[1] == b"400"
        assert rig.bridges == []


@pytest.mark.parametrize(
    "message",
    [
        bytes(MIB + 1),
        [bytes(MIB // 2), bytes(MIB // 2), bytes(16)],
    ],
)
async def test_real_server_closes_oversize_with_1009(message):
    async with serving() as rig:
        async with connect(rig.url, origin=rig.origin, compression=None) as sock:
            with pytest.raises(ConnectionClosed) as closed:
                await sock.send(message)
                await asyncio.wait_for(sock.recv(), 5)
            assert closed.value.rcvd.code == 1009
        assert rig.bridge.chunks == [] and rig.bridge.frames == []


async def test_logs_hold_no_secrets(caplog, capfd):
    entry.configure_logging()
    caplog.set_level(logging.DEBUG)
    typed, audio = "typed-hunter2", b"AUDIOSECRET!"
    frame = JPEG + b"FRAMESECRET"
    async with serving() as rig:
        async with connect(rig.url, origin=rig.origin) as sock:
            await sock.send(b"\x01" + audio)
            await sock.send(b"\x02" + frame)
            await sock.send(json.dumps({"type": "confirm", "id": typed, "allow": True}))
            await sock.send("{" + typed)
            await sock.send('{"type":"arm"}')
            assert json.loads(await sock.recv()) == protocol.armed(True)
            rig.bridge.outbound = [
                protocol.action("c", "type_text", {"text": typed}, {"ok": True}),
                b"MODELAUDIO",
                {"type": typed, "bad": object()},
            ]
            with pytest.raises(ConnectionClosed):  # the unserialisable event ends the session
                await sock.send(b"\x01go")
                while True:
                    await asyncio.wait_for(sock.recv(), 5)
        for url in (rig.url, rig.url + "bad"):
            with pytest.raises(InvalidStatus):
                async with connect(url, origin="http://evil.example"):
                    pass
    captured = capfd.readouterr()
    logged = caplog.text + captured.out + captured.err
    for secret in (TOKEN, KEY, typed, "AUDIOSECRET", "FRAMESECRET", "MODELAUDIO"):
        assert secret not in logged
    for name in ("websockets", "websockets.client", "google_genai.live", "uvicorn.error"):
        assert not logging.getLogger(name).isEnabledFor(logging.DEBUG)
    assert not logging.getLogger("uvicorn.error").isEnabledFor(logging.INFO)  # logs the URL


# --- entry point ---


@contextmanager
def launched(monkeypatch, tmp_path, desktop, key=KEY):
    calls = {}
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("GEMINI_API_KEY", key)
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path / "config"))
    monkeypatch.setenv("XDG_DATA_HOME", str(tmp_path / "data"))  # not the user's own history
    monkeypatch.setattr(entry, "open_desktop", desktop)
    monkeypatch.setattr(entry, "gemini_connect", lambda settings: "connect")
    monkeypatch.setattr(entry, "gemini_aim", lambda settings: None)
    monkeypatch.setattr(entry.uvicorn, "run", lambda app, **kw: calls.update(app=app, **kw))
    previous = signal.getsignal(signal.SIGTERM)  # main() replaces it
    try:
        yield calls
    finally:
        signal.signal(signal.SIGTERM, previous)


class FakeDesktop:
    closed = False

    def close(self):
        self.closed = True


def test_main(monkeypatch, tmp_path, capsys):
    desktop = FakeDesktop()
    monkeypatch.setattr(entry.secrets, "token_urlsafe", lambda n: f"tok{n}")
    with launched(monkeypatch, tmp_path, lambda *_: desktop) as calls:
        entry.main()
    assert "http://127.0.0.1:8765/#tok24" in capsys.readouterr().out
    assert calls["host"] == "127.0.0.1" and calls["port"] == 8765
    assert calls["access_log"] is False and calls["log_level"] == "warning"
    assert calls["ws_max_size"] == MIB
    assert desktop.closed


@pytest.mark.parametrize("error", [PermissionError("no"), UInputError("no")])
def test_main_explains_uinput(monkeypatch, tmp_path, capsys, error):
    def denied(*_):
        raise error

    with launched(monkeypatch, tmp_path, denied) as calls, pytest.raises(SystemExit) as stopped:
        entry.main()
    assert stopped.value.code == 1 and calls == {}
    assert "60-skyhand-uinput.rules" in capsys.readouterr().err


def test_main_explains_uinput_in_the_chosen_language(monkeypatch, tmp_path, capsys):
    def denied(*_):
        raise PermissionError

    Language(tmp_path / "config" / "skyhand" / "language").save("vi")
    with launched(monkeypatch, tmp_path, denied), pytest.raises(SystemExit):
        entry.main()
    told = capsys.readouterr().err
    assert "60-skyhand-uinput.rules" in told and "/dev/uinput" in told  # which the app looks for
    assert "không mở được" in told


def test_a_session_speaks_the_language_chosen_last(monkeypatch, tmp_path):
    spoken, shown = [], []

    def bridge(connect, desktop, guard, emit, language, locked, **_):
        assert locked is until_locked
        spoken.append(language)
        return FakeBridge(emit)

    class Button:
        def __init__(self, path, guard, pressed, tell, language, _where):
            shown.append(language)

        async def run(self):
            pass

    monkeypatch.setattr(entry.secrets, "token_urlsafe", lambda n: TOKEN)
    monkeypatch.setattr(entry, "LiveBridge", bridge)
    monkeypatch.setattr(entry, "StopButton", Button)
    with launched(monkeypatch, tmp_path, lambda *_: FakeDesktop()) as calls:
        entry.main()
    with TestClient(calls["app"], base_url=BASE) as client:
        for value in ("en", "vi"):
            until_free(client)
            assert language(client, value).status_code == 200
            with ws(client) as sock:
                sync(sock)
    assert spoken == shown == ["en", "vi"]


def test_main_starts_without_a_key_and_takes_it_from_the_page(monkeypatch, tmp_path):
    monkeypatch.setattr(entry.secrets, "token_urlsafe", lambda n: TOKEN)
    with launched(monkeypatch, tmp_path, lambda *_: FakeDesktop(), key="") as calls:
        entry.main()
    with TestClient(calls["app"], base_url=BASE) as client:
        assert client.get("/api/key", headers=AUTH).json()["set"] is False
        assert put_key(client).status_code == 200
    saved = tmp_path / "config" / "skyhand" / ".env"
    assert saved.read_text() == f"GEMINI_API_KEY={NEW_KEY}\n"


def test_watches_the_windows_from_start_to_end():
    windows = FakeWindows()
    app = server.create_app(
        Settings(api_key=KEY), Guard(), pytest.fail, TOKEN, None, windows=windows
    )
    with TestClient(app, base_url=BASE):
        assert windows.asked == ["open"]
    assert windows.asked == ["open", "close"]


def test_the_button_on_the_screen_stops(tmp_path, rig):
    presses, over = [], []

    class Button:
        def __init__(self, pressed, tell):
            presses.append(pressed)
            tell(False)

        async def run(self):
            try:
                await asyncio.Event().wait()
            finally:
                over.append(True)

    guard = Guard()
    app = server.create_app(
        Settings(api_key=KEY),
        guard,
        lambda emit: LiveBridge(FakeConnect(FakeSession()), rig.desktop, guard, emit),
        TOKEN,
        None,
        make_stop_button=Button,
    )
    with TestClient(app, base_url=BASE) as client:
        with ws(client) as sock:
            assert sock.receive_json() == protocol.stop_button(False)
            sock.send_json({"type": "arm"})
            while sock.receive_json() != protocol.armed(True):
                pass
            client.portal.call(presses[0])
            assert sock.receive_json() == protocol.armed(False)
            assert not guard.armed and guard.stops and not over
        while not over:
            time.sleep(0.01)


def test_turning_control_on_hands_over(app_rig, client):
    with ws(client) as sock:
        for message in ({"type": "stop"}, {"type": "pause"}, {"type": "resume"}):
            sock.send_json(message)
            sock.receive_json()
        assert app_rig.bridge.handed_over == 0
        sock.send_json({"type": "arm"})
        sock.receive_json()
        assert app_rig.bridge.handed_over == 1


def test_control_back_after_the_level_sheet_hands_over(app_rig, client):
    with ws(client) as sock:
        for message in ({"type": "resume"}, {"type": "arm"}, {"type": "pause"}, {"type": "resume"}):
            sock.send_json(message)
            sock.receive_json()
        assert app_rig.guard.armed and app_rig.bridge.handed_over == 2


def test_the_app_can_have_its_window_shown():
    windows = FakeWindows()
    app = server.create_app(
        Settings(api_key=KEY), Guard(), pytest.fail, TOKEN, None, windows=windows
    )
    with TestClient(app, base_url=BASE) as client:
        assert client.post("/api/show").status_code == 401
        assert "show" not in windows.asked
        assert client.post("/api/show", headers={"x-skyhand-token": TOKEN}).status_code == 200
    assert windows.asked == ["open", "show", "close"]


async def test_a_dropped_client_cannot_rearm():
    guard = Guard()
    queue = server._Client(guard)
    queue.fail()
    runner = asyncio.create_task(asyncio.sleep(1))
    server._handle_control('{"type":"arm"}', queue, FakeBridge(queue.emit), guard, runner)
    runner.cancel()
    assert not guard.armed


def test_repeated_arm_does_not_reset_the_budget(app_rig, client):
    with ws(client) as sock:
        arm(sock)
        while app_rig.guard.check_action() is None:
            pass
        arm(sock)
        assert app_rig.guard.check_action() == "action limit reached, ask the user"


# --- failure paths keep the key out of the log ---


def failing(where):
    """A bridge whose named method raises an error that carries the key."""

    class Failing(FakeBridge):
        pass

    async def fail(self, *args):
        raise RuntimeError(f"request refused: x-goog-api-key: {KEY}")

    setattr(Failing, where, fail)
    return Failing


def broken_factory(emit):
    raise RuntimeError(KEY)


async def broken_send(message):
    if message["type"] in ("websocket.send", "websocket.close"):
        raise RuntimeError(KEY)


@pytest.mark.parametrize("where", ["factory", "run", "audio", "close", "send"])
async def test_failure_logs_hold_no_key(app_rig, caplog, monkeypatch, where):
    caplog.set_level(logging.DEBUG)
    # A close that raised leaves the bridge running until the teardown gives up.
    monkeypatch.setattr(server, "_TEARDOWN_TIMEOUT", 0.05)
    app_rig.make = {"factory": broken_factory, "send": FakeBridge}.get(where) or failing(where)
    incoming = [{"type": "websocket.connect"}]
    if where == "audio":
        incoming.append({"type": "websocket.receive", "bytes": b"\x01ab"})
    if where == "send":
        incoming.append({"type": "websocket.receive", "text": '{"type":"stop"}'})
    if where == "close":
        incoming.append({"type": "websocket.disconnect", "code": 1001})
    app_task = drive(app_rig.app, GOOD, incoming, send=broken_send if where == "send" else None)
    if where == "run":  # the page stays open after the bridge dies
        task = asyncio.create_task(app_task)
        async with asyncio.timeout(2):
            while "RuntimeError" not in caplog.text:
                await asyncio.sleep(0)
        task.cancel()
        await asyncio.wait([task])
    else:
        await app_task
    assert "RuntimeError" in caplog.text  # the failure itself is reported
    assert KEY not in caplog.text


@pytest.mark.parametrize("stuck", ["close", "run"])
async def test_an_abandoned_teardown_is_logged(app_rig, caplog, monkeypatch, stuck):
    monkeypatch.setattr(server, "_TEARDOWN_TIMEOUT", 0.05)

    class Stuck(FakeBridge):
        async def run(self):
            await asyncio.Event().wait() if stuck == "run" else await self.done.wait()

        async def close(self):
            if stuck == "close":
                await asyncio.Event().wait()
            self.done.set()

    app_rig.make = Stuck
    gone = [{"type": "websocket.connect"}, {"type": "websocket.disconnect", "code": 1001}]
    await drive(app_rig.app, GOOD, gone)
    errors = [r.getMessage() for r in caplog.records if r.levelno == logging.ERROR]
    assert errors == ["bridge teardown abandoned after 0.05 s"]


async def test_a_clean_teardown_logs_no_error(app_rig, caplog):
    gone = [{"type": "websocket.connect"}, {"type": "websocket.disconnect", "code": 1001}]
    await drive(app_rig.app, GOOD, gone)
    assert not [r for r in caplog.records if r.levelno >= logging.WARNING]


# --- health and the URL file ---


def test_healthz(client):
    response = client.get("/healthz")
    assert response.status_code == 200 and response.content == b'{"ok":true}'
    assert response.headers["x-frame-options"] == "DENY"
    foreign = client.get("/healthz", headers={"host": "evil.example"})
    assert foreign.status_code == 400 and "ok" not in foreign.text


def test_healthz_beside_the_build(dist):
    with TestClient(Rig(dist).app, base_url=BASE) as client:
        assert client.get("/healthz").json() == {"ok": True}


@pytest.fixture
def service(monkeypatch, tmp_path):
    runtime = tmp_path / "run"
    runtime.mkdir()
    monkeypatch.setenv("SKYHAND_SERVICE", "1")
    monkeypatch.setenv("XDG_RUNTIME_DIR", str(runtime))
    monkeypatch.setattr(entry.secrets, "token_urlsafe", lambda n: "sekrit-token")
    return runtime


@pytest.mark.parametrize("stale", [False, True])
def test_service_writes_the_url_privately_and_never_prints_it(
    monkeypatch, tmp_path, capfd, service, stale
):
    url_file = service / "skyhand" / "url"
    page = service / "skyhand" / "open.html"
    if stale:  # left behind, and too open
        url_file.parent.mkdir(mode=0o755)
        for file in (url_file, page):
            file.write_text("old" * 100)
            file.chmod(0o644)
    seen = {}

    def run(app, **options):
        seen["url"] = url_file.read_text()
        seen["page"] = page.read_text()
        seen["modes"] = [p.stat().st_mode & 0o777 for p in (url_file, page, page.parent)]

    with launched(monkeypatch, tmp_path, lambda *_: FakeDesktop()):
        monkeypatch.setattr(entry.uvicorn, "run", run)
        previous = os.umask(0)
        try:
            entry.main()
        finally:
            os.umask(previous)
    assert seen["url"] == "http://127.0.0.1:8765/#sekrit-token\n"
    # No script, so that no browser setting for local files gets in the way.
    refresh = '<meta http-equiv="refresh" content="0;url=http://127.0.0.1:8765/#sekrit-token">'
    assert refresh in seen["page"] and "<script" not in seen["page"]
    assert seen["modes"] == [0o600, 0o600, 0o700]
    captured = capfd.readouterr()
    assert "sekrit-token" not in captured.out + captured.err
    assert str(url_file) in captured.out
    assert not url_file.exists() and not page.exists()  # the token dies with the process


def test_sigterm_still_cleans_up(monkeypatch, tmp_path, service):
    desktop = FakeDesktop()

    def run(app, **options):  # uvicorn raises the signal again once it has shut down
        assert (service / "skyhand" / "url").exists()
        if signal.getsignal(signal.SIGTERM) == signal.SIG_DFL:
            pytest.fail("SIGTERM would kill the process here")
        signal.raise_signal(signal.SIGTERM)

    with launched(monkeypatch, tmp_path, lambda *_: desktop):
        monkeypatch.setattr(entry.uvicorn, "run", run)
        with pytest.raises(SystemExit) as stopped:
            entry.main()
    assert not stopped.value.code and desktop.closed
    assert list((service / "skyhand").iterdir()) == []


def test_a_failed_url_file_leaves_nothing_behind(monkeypatch, tmp_path, service):
    (service / "skyhand" / "open.html").mkdir(parents=True)  # cannot be replaced
    with launched(monkeypatch, tmp_path, lambda *_: FakeDesktop()) as calls, pytest.raises(OSError):
        entry.main()
    assert calls == {} and not (service / "skyhand" / "url").exists()


def test_service_without_a_runtime_dir_stops(monkeypatch, tmp_path, capsys, service):
    monkeypatch.delenv("XDG_RUNTIME_DIR")
    with (
        launched(monkeypatch, tmp_path, lambda *_: FakeDesktop()) as calls,
        pytest.raises(SystemExit) as stopped,
    ):
        entry.main()
    captured = capsys.readouterr()
    assert stopped.value.code == 1 and calls == {}
    assert "XDG_RUNTIME_DIR" in captured.err
    assert "sekrit-token" not in captured.out + captured.err


# --- pictures that the server takes ---

LOOK = b"\x04"


class Desk:
    """An app that can capture the screen, and what it opened for that."""

    def __init__(self):
        self.screens = []
        self.works = True
        self.rig = Rig(open_screen=self.open)

    def open(self):
        self.screens.append(FakeScreen())
        self.screens[-1].available = lambda: self.works
        return self.screens[-1]

    @property
    def screen(self):
        return self.screens[-1]


@pytest.fixture
def desk():
    return Desk()


@pytest.fixture
def desk_client(desk):
    with TestClient(desk.rig.app, base_url=BASE) as client:
        yield client


def ws_seeing(client, screen="server"):
    return client.websocket_connect(f"/ws?token={TOKEN}&screen={screen}", headers=headers())


def look(sock):
    """Ask for a picture and return what the page is told, if that has changed."""
    sock.send_bytes(LOOK)
    return sock.receive_json()


def wait_for(true):
    deadline = time.monotonic() + 5
    while not true():
        assert time.monotonic() < deadline
        time.sleep(0.005)


def ask_screen(client, **sent):
    return client.get("/api/screen", headers={"host": HOST, "x-skyhand-token": TOKEN, **sent})


@pytest.mark.parametrize("works", [True, False])
def test_says_whether_it_can_capture(desk, desk_client, works):
    desk.works = works
    answer = ask_screen(desk_client)
    assert answer.json() == {"server": works}
    assert answer.headers["cache-control"] == "no-store"
    assert desk.screen.grabs == 0


def test_cannot_capture_without_a_way_to(client):
    assert ask_screen(client).json() == {"server": False}


def test_only_the_page_may_ask_whether(desk, desk_client):
    assert ask_screen(desk_client, **{"x-skyhand-token": "x"}).status_code == 401
    assert ask_screen(desk_client, origin="http://evil.example").status_code == 403
    assert desk.screens == []


def test_takes_a_picture_when_the_page_asks(desk, desk_client):
    with ws_seeing(desk_client) as sock:
        sync(sock)
        assert desk.screen.grabs == 0
        assert look(sock) == protocol.screen(True, False)
        bridge = desk.rig.bridge
        wait_for(lambda: bridge.frames)
        assert bridge.sends_pictures
        assert bridge.frames[0].startswith(b"\xff\xd8\xff")
        assert [(len(pixels), before) for pixels, before in bridge.overviews] == [(SIZE, 0)]


def test_takes_no_frames_from_a_page_that_leaves_it_to_the_server(desk, desk_client):
    with ws_seeing(desk_client) as sock:
        sock.send_bytes(b"\x03" + bytes(SIZE))
        sock.send_bytes(b"\x02" + JPEG)
        sync(sock)
        assert (desk.rig.bridge.frames, desk.rig.bridge.overviews) == ([], [])


@pytest.mark.parametrize("query", ["", "&screen=page", "&screen=server&screen=server"])
def test_does_not_capture_for_a_page_that_does_so_itself(desk, desk_client, query):
    with desk_client.websocket_connect(f"/ws?token={TOKEN}{query}", headers=headers()) as sock:
        sock.send_bytes(LOOK)
        sock.send_bytes(b"\x02" + JPEG)
        sync(sock)
        assert desk.screens == []
        assert desk.rig.bridge.frames == [JPEG]
        assert not desk.rig.bridge.sends_pictures


def test_stops_capturing_when_the_page_goes(desk, desk_client):
    with ws_seeing(desk_client) as sock:
        look(sock)
    assert desk.screen.closed.wait(5)
    assert desk.screen.ended.is_set()


def test_stops_capturing_at_once_even_if_the_bridge_lingers(desk, desk_client):
    class Slow(FakeBridge):
        async def close(self):
            await asyncio.to_thread(desk.screen.closed.wait, 5)
            self.closed_after = desk.screen.closed.is_set()
            await super().close()

    desk.rig.make = Slow
    with ws_seeing(desk_client) as sock:
        look(sock)
    wait_for(lambda: desk.rig.bridge.closed)
    assert desk.rig.bridge.closed_after


def test_stops_capturing_when_the_model_is_given_up(desk, desk_client):
    with ws_seeing(desk_client) as sock:
        look(sock)
        desk_client.portal.call(desk.rig.bridge.done.set)
        assert desk.screen.closed.wait(5)
        grabs = desk.screen.grabs
        sock.send_bytes(LOOK)
        sync(sock)
        assert desk.screen.grabs == grabs


def test_a_second_output_turns_control_off_and_keeps_it_off(desk, desk_client):
    guard = desk.rig.guard
    with ws_seeing(desk_client) as sock:
        look(sock)
        arm(sock)
        desk.screen.outputs = 2
        assert look(sock) == protocol.screen(True, True)
        assert sock.receive_json() == protocol.armed(False)
        guard.level = "full"
        for message in ('{"type":"arm"}', json.dumps({"type": "arm", "stops": guard.stops})):
            sock.send_text(message)
            assert sock.receive_json() == protocol.armed(False)
        desk.screen.outputs = 1
        assert look(sock) == protocol.screen(True, False)
        assert not guard.armed
        arm(sock)


def test_control_stays_on_with_a_second_output_that_can_be_worked_on(desk, desk_client):
    with ws_seeing(desk_client) as sock:
        look(sock)
        arm(sock)
        desk.screen.outputs, desk.rig.bridge.screen = 2, "eDP-1"
        sock.send_bytes(LOOK)
        wait_for(lambda: len(desk.rig.bridge.frames) == 2)
        assert desk.screen.wanted == [None, "eDP-1"]
        assert desk.rig.guard.armed


def test_a_second_output_ends_a_pause(desk, desk_client):
    with ws_seeing(desk_client) as sock:
        look(sock)
        arm(sock)
        sock.send_text('{"type":"pause"}')
        assert sock.receive_json() == protocol.armed(False)
        desk.screen.outputs = 2
        look(sock)
        assert sock.receive_json() == protocol.armed(False)
        sock.send_text('{"type":"resume"}')
        assert sock.receive_json() == protocol.armed(False)


# --- the API key ---

NEW_KEY = "AIzaFake-key_for.tests0123456789"


class KeyRig(Rig):
    def __init__(self, path, value=""):
        super().__init__()
        self.path = path
        self.key = ApiKey(value, path)
        self.app = server.create_app(
            Settings(api_key=value), self.guard, self.factory, TOKEN, None, api_key=self.key
        )


@pytest.fixture
def key_rig(tmp_path):
    return KeyRig(tmp_path / ".env")


@pytest.fixture
def key_client(key_rig):
    with TestClient(key_rig.app, base_url=BASE) as client:
        yield client


AUTH = {"x-skyhand-token": TOKEN}


def put_key(client, key=NEW_KEY):
    return client.put("/api/key", headers=AUTH, json={"key": key})


def test_a_key_is_set_and_replaced_but_never_given_back(key_rig, key_client, caplog):
    caplog.set_level("DEBUG")
    assert key_client.get("/api/key", headers=AUTH).json() == {"set": False, "locked": False}
    for key in (NEW_KEY, NEW_KEY + "2"):
        answers = [put_key(key_client, key), key_client.get("/api/key", headers=AUTH)]
        assert [a.json() for a in answers] == [{"set": True}, {"set": True, "locked": False}]
        assert all(NEW_KEY not in a.text + str(a.headers) for a in answers)
        assert key_rig.key.value == key and key in key_rig.path.read_text()
    assert NEW_KEY not in caplog.text


def test_the_key_needs_the_token_and_our_origin(key_rig, key_client):
    assert key_client.get("/api/key").status_code == 401
    assert key_client.put("/api/key", json={"key": NEW_KEY}).status_code == 401
    foreign = {**AUTH, "origin": "http://evil.example"}
    assert key_client.put("/api/key", headers=foreign, json={"key": NEW_KEY}).status_code == 403
    assert key_rig.key.value == ""


@pytest.mark.parametrize(
    "body", [b"", b"[]", b'{"key": 1}', b'{"key": "short"}', b'{"other": "x"}']
)
def test_a_bad_key_is_refused(key_rig, key_client, body):
    assert key_client.put("/api/key", headers=AUTH, content=body).status_code == 400
    assert key_rig.key.value == ""


def test_no_key_is_taken_during_a_session_nor_just_after(key_rig, key_client, monkeypatch):
    """Control on or off: the model may have typed it, in this page or in a second one."""
    with ws(key_client) as sock:
        sock.send_json({"type": "stop"})
        sock.receive_json()
        assert key_client.get("/api/key", headers=AUTH).json()["locked"] is True
        assert put_key(key_client).status_code == 409
    while not key_rig.bridge.closed:
        time.sleep(0.01)
    assert put_key(key_client).status_code == 409
    assert key_rig.key.value == "" and not key_rig.path.exists()
    now = time.monotonic()
    monkeypatch.setattr(server.time, "monotonic", lambda: now + 60)
    assert put_key(key_client).status_code == 200


def test_a_key_that_cannot_be_saved_is_not_used(key_rig, key_client, monkeypatch):
    def fail(*_):
        raise PermissionError(NEW_KEY)

    monkeypatch.setattr("skyhand.config.replace_file", fail)
    assert put_key(key_client).status_code == 503
    assert key_rig.key.value == ""


def put_idle(client, minutes=10):
    return client.put("/api/idle", headers=AUTH, json={"minutes": minutes})


@pytest.fixture
def idle_rig(tmp_path):
    rig = Rig()
    rig.idle = Idle(tmp_path / "idle.json")
    rig.app = server.create_app(
        Settings(api_key=KEY), rig.guard, rig.factory, TOKEN, None, idle=rig.idle
    )
    return rig


@pytest.fixture
def idle_client(idle_rig):
    with TestClient(idle_rig.app, base_url=BASE) as client:
        yield client


def test_the_idle_time_is_shown_and_kept(idle_rig, idle_client, tmp_path):
    assert idle_client.get("/api/idle", headers=AUTH).json() == {"minutes": 5}
    for minutes in (10, 0):
        assert put_idle(idle_client, minutes).json() == {"minutes": minutes}
        assert idle_client.get("/api/idle", headers=AUTH).json() == {"minutes": minutes}
        assert Idle(tmp_path / "idle.json").value == minutes


def test_the_idle_time_is_only_for_the_page(idle_rig, idle_client):
    foreign = {**AUTH, "origin": "http://evil.example"}
    for sent, status in (({}, 401), (foreign, 403)):
        assert idle_client.get("/api/idle", headers=sent).status_code == status
        answer = idle_client.put("/api/idle", headers=sent, json={"minutes": 0})
        assert answer.status_code == status
    assert idle_rig.idle.value == 5


@pytest.mark.parametrize(
    "body", [b"", b"0", b'{"minutes": "0"}', b'{"minutes": false}', b'{"minutes": 1}', b'{"m": 0}']
)
def test_a_bad_idle_time_is_refused(idle_rig, idle_client, body):
    assert idle_client.put("/api/idle", headers=AUTH, content=body).status_code == 400
    assert idle_rig.idle.value == 5


def test_the_idle_time_stays_during_a_session_and_just_after(idle_rig, idle_client, monkeypatch):
    """The model could turn it off in the page."""
    with ws(idle_client) as sock:
        sync(sock)
        assert put_idle(idle_client, 0).status_code == 409
    while not idle_rig.bridge.closed:
        time.sleep(0.01)
    assert put_idle(idle_client, 0).status_code == 409
    assert idle_rig.idle.value == 5
    now = time.monotonic()
    monkeypatch.setattr(server.time, "monotonic", lambda: now + 60)
    assert put_idle(idle_client, 0).status_code == 200


def test_an_idle_time_that_cannot_be_saved_is_not_used(idle_rig, idle_client, monkeypatch):
    def fail(*_):
        raise PermissionError

    monkeypatch.setattr("skyhand.config.replace_file", fail)
    assert put_idle(idle_client, 0).status_code == 503
    assert idle_rig.idle.value == 5


def test_a_session_gets_the_idle_time_chosen_last(monkeypatch, tmp_path):
    given = []

    def bridge(*_, idle_minutes, **__):
        given.append(idle_minutes)
        return FakeBridge(_[3])

    monkeypatch.setattr(entry.secrets, "token_urlsafe", lambda n: TOKEN)
    monkeypatch.setattr(entry, "LiveBridge", bridge)
    with launched(monkeypatch, tmp_path, lambda *_: FakeDesktop()) as calls:
        entry.main()
    with TestClient(calls["app"], base_url=BASE) as client:
        for minutes in (5, 30):
            until_free(client)
            if minutes != 5:
                now = time.monotonic()
                with monkeypatch.context() as later:
                    later.setattr(server.time, "monotonic", lambda now=now: now + 60)
                    assert put_idle(client, minutes).status_code == 200
            with ws(client) as sock:
                sync(sock)
    assert given == [5, 30]


def test_the_spoken_language_is_any_until_chosen(speaking):
    client = speaking[1]
    assert client.get("/api/hearing", headers=AUTH).json() == {"hearing": "any"}
    assert client.put("/api/hearing", headers=AUTH, json={"hearing": "vi"}).status_code == 200
    assert client.get("/api/hearing", headers=AUTH).json() == {"hearing": "vi"}
    assert client.put("/api/hearing", headers=AUTH, json={"hearing": "xx"}).status_code == 400
    assert client.get("/api/hearing").status_code == 401


def test_neither_language_changes_just_after_a_session(speaking):
    """The keys the model sent may still be arriving in the page."""
    client = speaking[1]
    with ws(client) as sock:
        sync(sock)
    assert client.put("/api/hearing", headers=AUTH, json={"hearing": "vi"}).status_code == 409
    assert client.post("/api/language", headers=AUTH, json={"language": "vi"}).status_code == 409
