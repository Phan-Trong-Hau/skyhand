"""The history API, and what a live session records."""

import asyncio
import sqlite3
import threading
import time

import pytest
from fastapi.testclient import TestClient
from test_server import BASE, KEY, ORIGIN, TOKEN, FakeBridge, arm, headers, sync, ws

from skyhand import protocol, server
from skyhand.config import Settings, history_path
from skyhand.history import History
from skyhand.safety import Guard

WARNING = {"type": "warning", "code": "history"}


@pytest.fixture
def path(tmp_path):
    return tmp_path / "skyhand" / "history.db"


@pytest.fixture
def history(path):
    history = History(path)
    yield history
    history.close()


class Rig:
    factory_class = FakeBridge

    def __init__(self, history):
        self.outbound: list = []
        self.guard = Guard()
        self.app = server.create_app(
            Settings(api_key=KEY), self.guard, self.factory, TOKEN, None, history
        )

    def factory(self, emit):
        self.bridge = self.factory_class(emit)
        self.bridge.outbound = self.outbound
        return self.bridge


@pytest.fixture
def rig(history):
    return Rig(history)


@pytest.fixture
def client(rig):
    with TestClient(rig.app, base_url=BASE) as client:
        yield client


def run_session(client, rig, events):
    """One page connection during which the bridge emits events."""
    rig.outbound[:] = events
    with ws(client) as sock:
        sock.send_bytes(b"\x01go")
        received = [sock.receive_json() for _ in events]
        sync(sock)
    return received


def api(client, method="GET", url="/api/sessions", token=TOKEN, **extra):
    sent = {} if token is None else {"x-skyhand-token": token}
    return client.request(method, url, headers={**sent, **extra})


def listed(client):
    return api(client).json()["sessions"]


def entries(client):
    [session] = listed(client)
    body = api(client, url=f"/api/sessions/{session['id']}").json()
    assert body["id"] == session["id"]
    return [(e["kind"], e["data"]) for e in body["entries"]]


def say(who, text):
    return protocol.transcript(who, text)


# --- what is recorded ---


def test_deltas_of_one_turn_become_one_entry(client, rig):
    run_session(
        client,
        rig,
        [
            say("user", "mở "),
            say("user", "trình duyệt"),
            say("model", "Được"),
            say("model", " rồi."),
            protocol.turn_complete(),
            say("user", "cảm ơn"),
        ],
    )
    assert entries(client) == [
        ("user", {"text": "mở trình duyệt"}),
        ("model", {"text": "Được rồi."}),
        ("user", {"text": "cảm ơn"}),  # kept although the turn never ended
    ]
    [session] = listed(client)
    assert session["title"] == "mở trình duyệt" and session["count"] == 3
    assert session["ended_at"] is not None


def test_an_interruption_does_not_split_the_users_line(client, rig):
    run_session(
        client,
        rig,
        [
            say("model", "Tôi sẽ"),
            say("user", "khoan "),
            protocol.interrupted(),
            protocol.turn_complete(),  # of the interrupted reply
            say("user", "đã"),
            protocol.turn_complete(),
        ],
    )
    assert entries(client) == [("model", {"text": "Tôi sẽ"}), ("user", {"text": "khoan đã"})]


def test_a_typed_message_is_a_line_of_its_own(client, rig):
    run_session(
        client,
        rig,
        [
            say("model", "Tôi sẽ"),
            say("user", "khoan"),
            protocol.interrupted(),
            protocol.turn_complete(),
            say("user", " đã"),
            protocol.interrupted(),
            protocol.turn_complete(),
            protocol.transcript("user", "mở nhạc", typed=True),
            protocol.turn_complete(),
            say("user", "cảm ơn"),
        ],
    )
    lines = ["khoan đã", "mở nhạc", "cảm ơn"]
    assert entries(client) == [
        ("model", {"text": "Tôi sẽ"}),
        *(("user", {"text": line}) for line in lines),
    ]


def test_actions_and_approvals_are_recorded_in_order(client, rig):
    args = {"keys": ["enter"]}
    run_session(
        client,
        rig,
        [
            say("user", "gửi đi"),
            protocol.confirm_request("c1", "press_keys", args, "4", True),
            protocol.confirm_voice("c1", "repeat"),
            protocol.confirm_closed("c1", True),
            protocol.action("c1", "press_keys", args, {"ok": True}),
            protocol.status("connected"),
            protocol.armed(True),
            say("model", "Đã gửi"),
            protocol.turn_complete(),
        ],
    )
    assert entries(client) == [
        ("user", {"text": "gửi đi"}),
        ("confirm", {"name": "press_keys", "args": args, "allowed": True}),
        ("action", {"name": "press_keys", "args": args, "result": {"ok": True}}),
        ("model", {"text": "Đã gửi"}),
    ]


def test_a_session_with_nothing_said_is_not_listed(client, rig):
    run_session(client, rig, [protocol.status("connected"), say("user", "  ")])
    assert listed(client) == []


def test_no_token_or_key_reaches_the_database(client, rig, path):
    run_session(
        client,
        rig,
        [
            say("user", KEY[:6]),  # split across deltas
            say("user", KEY[6:]),
            say("model", f"{ORIGIN}/#{TOKEN}"),
            protocol.action("a", "type_text", {"text": TOKEN, KEY: [KEY]}, {"error": KEY}),
        ],
    )
    assert len(entries(client)) == 3
    data = path.read_bytes()
    assert KEY.encode() not in data and TOKEN.encode() not in data


def test_deleting_everything_during_a_session_keeps_recording(client, rig):
    rig.outbound[:] = [say("user", "một"), protocol.turn_complete()]
    with ws(client) as sock:
        sock.send_bytes(b"\x01go")
        sock.receive_json(), sock.receive_json()
        assert api(client, "DELETE").status_code == 200
        rig.outbound[:] = [say("user", "hai"), protocol.turn_complete()]
        sock.send_bytes(b"\x01go")
        sock.receive_json(), sock.receive_json()
        sync(sock)
    assert entries(client) == [("user", {"text": "hai"})]


# --- failures ---


def corrupt(path):
    path.parent.mkdir()
    path.write_bytes(b"garbage" * 200)


def unwritable(path):
    path.mkdir(parents=True)  # a directory where the file should be


@pytest.mark.parametrize("damage", [corrupt, unwritable])
def test_broken_storage_warns_once_and_the_session_works(client, rig, path, damage):
    damage(path)
    rig.outbound[:] = [say("user", "xin chào"), protocol.turn_complete()]
    with ws(client) as sock:
        assert sock.receive_json() == WARNING
        sock.send_bytes(b"\x01go")
        assert [sock.receive_json() for _ in range(2)] == rig.outbound
        sync(sock)  # and no second warning
    assert api(client).status_code == 503


def test_a_write_failing_mid_session_warns(client, rig, history, monkeypatch, caplog):
    def full(*args):
        raise sqlite3.OperationalError(f"database or disk is full {KEY}")

    monkeypatch.setattr(history, "add", full)
    rig.outbound[:] = [say("user", "xin chào"), protocol.turn_complete()]
    with ws(client) as sock:
        sock.send_bytes(b"\x01go")
        got = [sock.receive_json() for _ in range(3)]
        assert got.count(WARNING) == 1
        sync(sock)
    assert KEY not in caplog.text and "OperationalError" in caplog.text


def test_a_slow_write_does_not_block_the_session(client, rig, history, monkeypatch):
    release = threading.Event()
    real = history.add

    def slow(*args):
        release.wait(5)
        return real(*args)

    monkeypatch.setattr(history, "add", slow)
    rig.outbound[:] = [say("user", "a"), protocol.turn_complete()]
    started = time.monotonic()
    with ws(client) as sock:
        sock.send_bytes(b"\x01go")
        sock.receive_json(), sock.receive_json()
        sync(sock)
        assert client.get("/healthz").status_code == 200
        assert time.monotonic() - started < 4
        release.set()
    assert entries(client) == [("user", {"text": "a"})]


async def test_reading_does_not_block_the_loop(rig, history, monkeypatch):
    release = threading.Event()
    monkeypatch.setattr(history, "sessions", lambda: release.wait(5) and [])
    route = next(r for r in rig.app.routes if getattr(r, "path", "") == "/api/sessions")

    class Request:
        headers = type("H", (), {"getlist": lambda self, n: [TOKEN] if "token" in n else []})()

    reading = asyncio.create_task(route.endpoint(Request()))
    await asyncio.sleep(0.05)
    assert not reading.done()
    release.set()
    assert (await reading).status_code == 200


# --- the API ---


ROUTES = [
    ("GET", "/api/sessions"),
    ("GET", "/api/sessions/1"),
    ("DELETE", "/api/sessions/1"),
    ("DELETE", "/api/sessions"),
]


@pytest.fixture
def stored(history):
    session = history.start()
    history.add(session, "user", {"text": "x"})
    return session


@pytest.mark.parametrize(("method", "url"), ROUTES)
@pytest.mark.parametrize("token", [None, "", "wrong", TOKEN + "x", "é".encode("latin-1")])
def test_wrong_token_is_401(client, history, stored, method, url, token):
    response = api(client, method, url, token)
    assert response.status_code == 401 and response.json() == {"ok": False}
    assert len(history.sessions()) == 1


@pytest.mark.parametrize(("method", "url"), ROUTES)
@pytest.mark.parametrize("origin", ["null", "http://evil.example", "http://127.0.0.1:8766"])
def test_foreign_origin_is_403(client, history, stored, method, url, origin):
    assert api(client, method, url, origin=origin).status_code == 403
    assert len(history.sessions()) == 1


def test_repeated_token_header_is_refused(client, stored):
    pairs = [("x-skyhand-token", TOKEN), ("x-skyhand-token", TOKEN)]
    assert client.get("/api/sessions", headers=pairs).status_code == 401


@pytest.mark.parametrize(("method", "url"), ROUTES)
def test_foreign_host_is_refused(client, stored, method, url):
    assert api(client, method, url, host="evil.example").status_code == 400


@pytest.mark.parametrize("origin", [ORIGIN, "http://localhost:8765"])
def test_our_origin_is_accepted_and_nothing_is_cached(client, stored, origin):
    response = api(client, **headers(host=None, origin=origin))
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert "access-control-allow-origin" not in response.headers


@pytest.mark.parametrize("method", ["GET", "DELETE"])
@pytest.mark.parametrize("name", ["999", "0", "-1", "abc", "1.5", "9" * 40, "%C2%B2"])
def test_unknown_id_is_404(client, stored, method, name):
    assert api(client, method, f"/api/sessions/{name}").status_code == 404


def test_delete_one_and_all(client, history, stored):
    other = history.start()
    history.add(other, "user", {"text": "y"})
    assert api(client, "DELETE", f"/api/sessions/{stored}").json() == {"ok": True}
    assert [s["id"] for s in listed(client)] == [other]
    assert api(client, "DELETE").json() == {"ok": True}
    assert listed(client) == []


# --- while control is armed the model can click, so nothing is deleted ---


@pytest.mark.parametrize("url", ["/api/sessions", "/api/sessions/{}", "/api/sessions/999"])
def test_delete_is_409_while_armed(client, rig, history, stored, url):
    url = url.format(stored)
    rig.guard.arm()
    response = api(client, "DELETE", url)
    assert response.status_code == 409 and response.json() == {"ok": False}
    assert [s["id"] for s in history.sessions()] == [stored]
    assert api(client).status_code == 200  # reading is still allowed
    rig.guard.stop()
    assert api(client, "DELETE", url).status_code != 409


def test_a_stranger_learns_nothing_of_the_switch(client, rig, stored):
    rig.guard.arm()
    assert api(client, "DELETE", token="wrong").status_code == 401
    assert api(client, "DELETE", origin="http://evil.example").status_code == 403


def test_a_delete_refused_while_armed_drops_nothing(client, rig):
    with ws(client) as sock:
        arm(sock)
        emit_now(sock, rig, say("user", "một "))
        assert api(client, "DELETE").status_code == 409
        emit_now(sock, rig, say("user", "hai"), protocol.turn_complete())
        sync(sock)
    said = [entry for entry in entries(client) if entry[0] != "control"]
    assert said == [("user", {"text": "một hai"})]


# --- where it lives ---


def test_history_path_follows_xdg(tmp_path):
    assert history_path({"XDG_DATA_HOME": str(tmp_path)}) == tmp_path / "skyhand" / "history.db"


@pytest.mark.parametrize("env", [{}, {"XDG_DATA_HOME": ""}, {"XDG_DATA_HOME": "relative"}])
def test_history_path_defaults_to_local_share(env, tmp_path, monkeypatch):
    monkeypatch.setenv("HOME", str(tmp_path))
    assert history_path(env) == tmp_path / ".local/share/skyhand/history.db"


def emit_now(sock, rig, *events):
    rig.outbound[:] = events
    sock.send_bytes(b"\x01go")
    for _ in events:
        sock.receive_json()


@pytest.mark.parametrize("which", ["all", "current"])
def test_delete_drops_the_half_finished_line(client, rig, which):
    with ws(client) as sock:
        emit_now(sock, rig, say("user", "một"), protocol.turn_complete())
        emit_now(sock, rig, say("user", "bí mật "), say("model", "cũ "))
        [session] = listed(client)
        url = "/api/sessions" + ("" if which == "all" else f"/{session['id']}")
        assert api(client, "DELETE", url).status_code == 200
        emit_now(sock, rig, say("user", "hai"), protocol.turn_complete())
        sync(sock)
    assert entries(client) == [("user", {"text": "hai"})]


def test_deleting_another_session_keeps_the_half_finished_line(client, rig, history):
    other = history.start()
    history.add(other, "user", {"text": "old"})
    with ws(client) as sock:
        emit_now(sock, rig, say("user", "một "))
        assert api(client, "DELETE", f"/api/sessions/{other}").status_code == 200
        emit_now(sock, rig, say("user", "hai"), protocol.turn_complete())
        sync(sock)
    assert entries(client) == [("user", {"text": "một hai"})]


def test_a_refused_delete_drops_nothing(client, rig):
    with ws(client) as sock:
        emit_now(sock, rig, say("user", "một "))
        assert api(client, "DELETE", token="wrong").status_code == 401
        emit_now(sock, rig, say("user", "hai"), protocol.turn_complete())
        sync(sock)
    assert entries(client) == [("user", {"text": "một hai"})]


class LastWords(FakeBridge):
    async def close(self):
        await self.emit(say("user", "lời cuối"))  # no turn_complete follows
        await super().close()


def test_what_the_bridge_says_while_closing_is_recorded(client, rig, monkeypatch):
    monkeypatch.setattr(rig, "factory_class", LastWords)
    with ws(client) as sock:
        sync(sock)
    assert entries(client) == [("user", {"text": "lời cuối"})]


# --- what turned control on and off ---


def control(client):
    return [data for kind, data in entries(client) if kind == "control"]


def test_history_says_what_turned_control_on_and_off(rig, client):
    rig.outbound[:] = [say("user", "hi"), protocol.turn_complete(), protocol.armed(False)]
    with ws(client) as sock:

        def send(message, answers=1):
            sock.send_json(message)
            for _ in range(answers):
                sock.receive_json()

        send({"type": "arm"})
        send({"type": "stop", "by": "esc"})
        send({"type": "stop", "by": "esc"})  # already off: nothing to say
        send({"type": "arm"})
        rig.bridge.acting = True
        send({"type": "stop", "by": "switch"})
        rig.bridge.acting = False
        send({"type": "arm"})
        send({"type": "pause"})
        send({"type": "resume"})
        client.post("/api/stop", headers=headers(origin=None))
        sock.receive_json()
        send({"type": "arm"})
        send({"type": "stop", "by": {"x": KEY}})
        sock.send_bytes(b"\x01go")
        for _ in rig.outbound:
            sock.receive_json()
    assert control(client) == [
        {"on": True, "by": "switch"},
        {"on": False, "by": "esc"},
        {"on": True, "by": "switch"},
        {"on": False, "by": "switch", "acting": True},
        {"on": True, "by": "switch"},
        {"on": False, "by": "level"},
        {"on": True, "by": "level"},
        {"on": False, "by": "shortcut"},
        {"on": True, "by": "switch"},
        {"on": False, "by": "page"},
        {"on": False, "by": "word"},
    ]


def test_history_says_when_a_session_ended_control_by_itself(rig, client):
    ended = protocol.session_ended("idle", 5)
    rig.outbound[:] = [say("user", "hi"), protocol.armed(False, "idle"), ended]
    with ws(client) as sock:
        sock.send_bytes(b"\x01go")
        for _ in rig.outbound:
            last = sock.receive_json()
    assert last == {"type": "session_ended", "reason": "idle", "minutes": 5}
    assert control(client) == [{"on": False, "by": "idle"}]


def test_session_with_nothing_but_control_is_not_kept(rig, client):
    with ws(client) as sock:
        arm(sock)
    assert listed(client) == []


def test_control_does_not_count_as_an_entry(rig, client):
    rig.outbound[:] = [say("user", "hi")]
    with ws(client) as sock:
        arm(sock)
        sock.send_bytes(b"\x01go")
        sock.receive_json()
        sync(sock)
    assert [session["count"] for session in listed(client)] == [1]
