"""The traces over HTTP, and what a session through the socket leaves of them."""

import sqlite3
import time

import pytest
import test_history_api
from fastapi.testclient import TestClient
from test_history_api import KEY, WARNING, api, corrupt, unwritable
from test_live import FakeConnect, FakeSession, calls, content, move
from test_server import AUTH, BASE, ORIGIN, TOKEN, FakeBridge, FakeDesktop, arm, launched, sync, ws

from skyhand import __main__ as entry
from skyhand import protocol, server
from skyhand.config import Settings, load_settings
from skyhand.live import LiveBridge
from skyhand.safety import Guard

path, history = test_history_api.path, test_history_api.history  # the fixtures

URLS = ["/api/stats", "/api/sessions/1/trace"]
EMPTY = {
    "days": 30,
    "sessions": 0,
    "connections": {"tried": 0, "lost": 0, "fatal": 0},
    "turns": {"count": 0, "interrupted": 0, "first_ms": {"p50": None, "p95": None}},
    "calls": [],
    "approvals": {"asked": 0, "allowed": 0, "ms": {"p50": None, "p95": None}},
    "tokens": None,
    "cost_usd": None,
    "by_day": [],
}


class Rig:
    """The server with a real bridge, a scripted model and fake devices."""

    def __init__(self, desktop, history, **settings):
        self.guard = Guard()
        self.session = FakeSession()
        self.desktop = desktop
        self.app = server.create_app(
            Settings(api_key=KEY, **settings), self.guard, self.bridge, TOKEN, None, history
        )

    def bridge(self, emit):
        connect = FakeConnect(self.session)
        return LiveBridge(connect, self.desktop, self.guard, emit, model="m1")


@pytest.fixture
def serve(rig, history):
    clients = []

    def serve(**settings):
        made = Rig(rig.desktop, history, **settings)
        client = TestClient(made.app, base_url=BASE)
        clients.append(client)
        client.__enter__()
        return made, client

    yield serve
    for client in clients:
        client.__exit__(None, None, None)


@pytest.fixture
def client(serve):
    return serve()[1]


def one_action(rig, client):
    """A session in which the model moves the pointer. What the page was sent."""
    got = []

    def until(*kinds):
        while not {event["type"] for event in got}.issuperset(kinds):
            got.append(sock.receive_json())

    with ws(client) as sock:
        until("status")
        sock.send_json({"type": "arm"})
        until("armed")
        client.portal.call(rig.session.say, calls(move("a")), content(turn_complete=True))
        until("action", "turn_complete")
    return got


def stored(history, *records):
    session = history.start()
    history.add(session, "user", {"text": "x"})
    for kind, data in records:
        history.add_trace(session, kind, data)
    return session


# --- a session leaves a trace


def test_a_session_leaves_a_trace(serve):
    rig, client = serve()
    got = one_action(rig, client)
    assert [event["result"] for event in got if event["type"] == "action"] == [{"ok": True}]
    [session] = api(client).json()["sessions"]
    body = api(client, url=f"/api/sessions/{session['id']}/trace").json()
    assert body["id"] == session["id"]
    kinds = [record["kind"] for record in body["trace"]]
    assert kinds[:2] == ["connect", "connected"] and sorted(kinds[2:]) == ["call", "turn"]
    assert set(body["trace"][0]) == {"at", "kind", "data"}
    assert body["trace"][0]["data"]["model"] == "m1"
    stats = api(client, url="/api/stats").json()
    assert (stats["days"], stats["sessions"], stats["connections"]["tried"]) == (30, 1, 1)
    assert [(tool["name"], tool["count"]) for tool in stats["calls"]] == [("move", 1)]


def test_no_trace_is_kept_if_the_user_wants_none(serve, history):
    rig, client = serve(trace=False)
    one_action(rig, client)
    [session] = api(client).json()["sessions"]  # the history is another matter
    url = f"/api/sessions/{session['id']}/trace"
    assert api(client, url=url).json() == {"id": session["id"], "trace": []}
    assert history.traces_since(0) == []
    assert api(client, url="/api/stats").json() == EMPTY


@pytest.mark.parametrize("damage", [corrupt, unwritable])
def test_broken_storage_warns_once_and_the_session_goes_on(serve, path, damage):
    damage(path)
    rig, client = serve()
    got = one_action(rig, client)
    assert got.count(WARNING) == 1
    assert [event["result"] for event in got if event["type"] == "action"] == [{"ok": True}]


def test_a_full_disk_for_the_trace_alone_ends_only_that(serve, history, monkeypatch, caplog):
    def full(*_):
        raise sqlite3.OperationalError(f"disk is full {KEY}")

    monkeypatch.setattr(history, "add_trace", full)
    rig, client = serve()
    got = one_action(rig, client)
    assert WARNING not in got and len(api(client).json()["sessions"]) == 1
    assert caplog.text.count("trace not saved") == 1 and KEY not in caplog.text


def test_deleting_everything_in_a_session_leaves_none_of_its_trace(serve, history):
    _, client = serve()
    with ws(client) as sock:
        while sock.receive_json() != protocol.status("connected"):
            pass
        assert api(client, "DELETE").status_code == 200
        assert history.traces_since(0) == []
        arm(sock)
        sync(sock)


# --- who may read


@pytest.mark.parametrize("url", URLS)
def test_strangers_are_refused(client, history, url):
    stored(history)
    for token in (None, "", "wrong", TOKEN + "x"):
        assert api(client, url=url, token=token).status_code == 401
    for origin in ("null", "http://evil.example"):
        assert api(client, url=url, origin=origin).status_code == 403
    assert api(client, url=url, host="evil.example").status_code == 400
    answer = api(client, url=url, origin=ORIGIN)
    assert answer.status_code == 200 and answer.headers["cache-control"] == "no-store"


def test_a_stranger_does_not_learn_that_the_days_are_wrong(client):
    assert api(client, url="/api/stats?days=99", token="wrong").status_code == 401


@pytest.mark.parametrize("url", URLS)
def test_a_broken_file_is_503(client, path, url):
    corrupt(path)
    answer = api(client, url=url)
    assert answer.status_code == 503 and answer.json() == {"ok": False}


@pytest.mark.parametrize("name", ["999", "0", "-1", "abc", "9" * 40])
def test_an_unknown_session_is_404(client, history, name):
    stored(history)
    assert api(client, url=f"/api/sessions/{name}/trace").status_code == 404


def test_a_session_of_which_only_the_loss_is_known_has_a_trace(client, history):
    session = history.start()
    history.add_trace(session, "lost", {"detail": "x", "fatal": True})
    [record] = api(client, url=f"/api/sessions/{session}/trace").json()["trace"]
    assert (record["kind"], record["data"]) == ("lost", {"detail": "x", "fatal": True})


# --- the period


def test_the_numbers_are_of_the_days_asked_for(client, history, monkeypatch):
    now = time.time()
    lost = ("lost", {"detail": "x", "fatal": False})
    for age in (20, 3, 0):
        monkeypatch.setattr("skyhand.history.time.time", lambda age=age: now - age * 86400)
        stored(history, lost)
    monkeypatch.undo()
    for days, count in (("1", 1), ("7", 2), ("30", 3)):
        stats = api(client, url=f"/api/stats?days={days}").json()
        assert (stats["days"], stats["connections"]["lost"]) == (int(days), count)


@pytest.mark.parametrize("query", ["0", "31", "-1", "x", "", "1.5", "%C2%B2", "7&days=7"])
def test_other_days_are_refused(client, query):
    answer = api(client, url=f"/api/stats?days={query}")
    assert answer.status_code == 400 and answer.json() == {"ok": False}


# --- the setting


@pytest.mark.parametrize(
    ("value", "kept"),
    [(None, True), ("", True), ("1", True), ("0", False), (" 0 ", False), ("off", False)],
)
def test_the_variable_turns_traces_off(value, kept, tmp_path):
    env = {} if value is None else {"SKYHAND_TRACE": value}
    assert load_settings(env, need_key=False).trace is kept
    file = tmp_path / ".env"
    file.write_text("".join(f"{name}={given}\n" for name, given in env.items()))
    assert load_settings({}, file, need_key=False).trace is kept


@pytest.mark.parametrize("value", ["1", "0"])
def test_main_passes_on_the_setting_and_the_model(monkeypatch, tmp_path, value):
    made = []

    def bridge(_connect, _desktop, _guard, emit, model, **_):
        made.append((model, FakeBridge(emit)))
        made[-1][1].tracer = None
        return made[-1][1]

    monkeypatch.setenv("GEMINI_MODEL", "m2")
    monkeypatch.setenv("SKYHAND_TRACE", value)
    monkeypatch.setattr(entry.secrets, "token_urlsafe", lambda n: TOKEN)
    monkeypatch.setattr(entry, "LiveBridge", bridge)
    with launched(monkeypatch, tmp_path, lambda *_: FakeDesktop()) as started:
        entry.main()
    with TestClient(started["app"], base_url=BASE) as client:
        with ws(client) as sock:
            sync(sock)
        assert client.get("/api/stats", headers=AUTH).status_code == 200
    [(model, bridge)] = made
    assert model == "m2" and bool(bridge.tracer) is (value == "1")
