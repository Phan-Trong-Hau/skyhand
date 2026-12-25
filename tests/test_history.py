import sqlite3
import stat
import time
from concurrent.futures import ThreadPoolExecutor

import pytest

from skyhand import history as history_module
from skyhand.history import History, Recorder

DAY = 24 * 3600


@pytest.fixture
def path(tmp_path):
    return tmp_path / "data" / "skyhand" / "history.db"


@pytest.fixture
def history(path):
    history = History(path)
    yield history
    history.close()


def mode(path):
    return stat.S_IMODE(path.stat().st_mode)


def test_entries_come_back_in_order(history):
    session = history.start()
    history.add(session, "user", {"text": "mở trình duyệt"})
    history.add(session, "action", {"name": "click", "args": {"x": 1}, "result": {"ok": True}})
    entries = history.entries(session)
    assert [(e["kind"], e["data"]) for e in entries] == [
        ("user", {"text": "mở trình duyệt"}),
        ("action", {"name": "click", "args": {"x": 1}, "result": {"ok": True}}),
    ]
    assert all(isinstance(e["at"], float) and set(e) == {"at", "kind", "data"} for e in entries)


def test_sessions_are_listed_newest_first_with_a_title_and_count(history):
    first = history.start()
    history.add(first, "model", {"text": "Xin chào"})
    history.add(first, "user", {"text": "  " + "a" * 70})
    history.add(first, "user", {"text": "second line"})
    history.finish(first)
    second = history.start()
    history.add(second, "model", {"text": "hi"})
    newest, oldest = history.sessions()
    assert (oldest["id"], oldest["title"], oldest["count"]) == (first, "a" * 60, 3)
    assert oldest["ended_at"] >= oldest["started_at"]
    assert (newest["id"], newest["title"], newest["ended_at"]) == (second, "", None)
    assert set(newest) == {"id", "started_at", "ended_at", "title", "count"}
    assert history.sessions(limit=1) == [newest]


def test_empty_sessions_are_not_listed_or_kept(history, path):
    history.start()  # still open
    history.finish(history.start())
    assert history.sessions() == []
    with sqlite3.connect(path) as database:
        assert database.execute("SELECT count(*) FROM sessions").fetchone() == (1,)


def test_modes_are_private(history, path):
    history.add(history.start(), "user", {"text": "x"})
    assert mode(path) == 0o600
    assert mode(path.parent) == 0o700


def test_loose_modes_are_tightened(path):
    path.parent.mkdir(parents=True, mode=0o755)
    path.touch(mode=0o644)
    history = History(path)
    history.start()
    history.close()
    assert mode(path) == 0o600
    assert mode(path.parent) == 0o700


def test_delete_one(history):
    keep, drop = history.start(), history.start()
    history.add(keep, "user", {"text": "keep"})
    history.add(drop, "user", {"text": "drop"})
    assert history.delete(drop) is True
    assert history.delete(drop) is False
    assert history.entries(drop) == []
    assert [s["id"] for s in history.sessions()] == [keep]


def test_deleted_text_does_not_stay_in_the_file(history, path):
    session = history.start()
    history.add(session, "user", {"text": "mat-khau-cua-toi"})
    history.delete(session)
    assert b"mat-khau-cua-toi" not in path.read_bytes()


def test_clear(history, path):
    history.add(history.start(), "user", {"text": "mat-khau-cua-toi"})
    history.clear()
    assert history.sessions() == []
    assert b"mat-khau-cua-toi" not in path.read_bytes()


def test_adding_to_a_deleted_session_stores_nothing(history):
    old = history.start()
    history.clear()
    assert history.add(old, "user", {"text": "x"}) is False
    new = history.start()
    assert new != old  # ids are not reused
    assert history.add(new, "user", {"text": "y"}) is True
    assert history.entries(old) == []


def test_history_outlives_the_object(history, path):
    session = history.start()
    history.add(session, "user", {"text": "x"})
    history.close()
    assert History(path).sessions()[0]["id"] == session


def test_a_corrupt_file_raises_but_clear_removes_it(path):
    path.parent.mkdir(parents=True)
    path.write_bytes(b"this is not a database" * 100)
    history = History(path)
    with pytest.raises(sqlite3.DatabaseError):
        history.start()
    assert path.read_bytes().startswith(b"this is")  # reading never destroys it
    history.clear()
    assert history.sessions() == []
    history.close()


def test_clear_keeps_a_locked_database(history, path):
    history.add(history.start(), "user", {"text": "x"})
    other = sqlite3.connect(path)
    other.execute("BEGIN EXCLUSIVE")
    try:
        with pytest.raises(sqlite3.OperationalError):
            history.clear()
    finally:
        other.rollback()
        other.close()
    assert len(history.sessions()) == 1


# --- traces


def set_clock(monkeypatch, now):
    monkeypatch.setattr(history_module.time, "time", lambda: now)


def session_ids(path):
    with sqlite3.connect(path) as database:
        return [row[0] for row in database.execute("SELECT id FROM sessions ORDER BY id")]


def test_traces_come_back_in_order(history):
    first, second = history.start(), history.start()
    history.add_trace(first, "connect", {"model": "m"})
    history.add_trace(second, "note", {"text": "[skyhand] x"})
    history.add_trace(first, "connected", {"ms": 3})
    trace = history.trace(first)
    assert [(t["kind"], t["data"]) for t in trace] == [
        ("connect", {"model": "m"}),
        ("connected", {"ms": 3}),
    ]
    assert all(isinstance(t["at"], float) and set(t) == {"at", "kind", "data"} for t in trace)
    assert history.entries(first) == []
    assert history.trace(99) == []


def test_traces_since_a_time_name_their_session(history, monkeypatch):
    first, second = history.start(), history.start()
    for now, session in ((100.0, first), (200.0, second), (300.0, first)):
        set_clock(monkeypatch, now)
        history.add_trace(session, "note", {"text": str(now)})
    assert history.traces_since(200.0) == [
        {"session_id": second, "at": 200.0, "kind": "note", "data": {"text": "200.0"}},
        {"session_id": first, "at": 300.0, "kind": "note", "data": {"text": "300.0"}},
    ]


def test_a_database_from_before_traces_keeps_what_it_has(path):
    path.parent.mkdir(parents=True)
    with sqlite3.connect(path) as database:
        database.executescript("""
            CREATE TABLE sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                started_at REAL NOT NULL,
                ended_at REAL,
                title TEXT NOT NULL DEFAULT ''
            );
            CREATE TABLE entries (
                id INTEGER PRIMARY KEY,
                session_id INTEGER NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
                at REAL NOT NULL,
                kind TEXT NOT NULL,
                data TEXT NOT NULL
            );
            CREATE INDEX entries_of ON entries (session_id);
            INSERT INTO sessions VALUES (7, 1.0, 2.0, 'old');
            INSERT INTO entries VALUES (1, 7, 1.5, 'user', '{"text": "old"}');
        """)
    database.close()
    history = History(path)
    new = history.start()
    assert history.add_trace(new, "note", {"text": "x"}) is True
    assert new == 8 and [s["title"] for s in history.sessions()] == ["old"]
    assert history.entries(7) == [{"at": 1.5, "kind": "user", "data": {"text": "old"}}]
    assert history.trace(7) == []
    history.close()


@pytest.mark.parametrize("everything", [False, True])
def test_a_trace_goes_with_its_session(history, path, everything):
    session = history.start()
    history.add_trace(session, "note", {"text": "mat-khau-cua-toi"})
    history.clear() if everything else history.delete(session)
    assert history.trace(session) == [] == history.traces_since(0)
    assert b"mat-khau-cua-toi" not in path.read_bytes()
    assert history.add_trace(session, "note", {"text": "late"}) is False


def test_old_traces_go_when_a_session_starts_and_entries_stay(history, path, monkeypatch):
    now = time.time()
    set_clock(monkeypatch, now - 31 * DAY)
    old = history.start()
    history.add(old, "user", {"text": "kept"})
    history.add_trace(old, "note", {"text": "mat-khau-cua-toi"})
    history.finish(old)
    set_clock(monkeypatch, now - 29 * DAY)
    recent = history.start()
    history.add_trace(recent, "note", {"text": "recent"})
    set_clock(monkeypatch, now)
    history.start()
    assert [t["data"]["text"] for t in history.traces_since(0)] == ["recent"]
    assert [e["data"]["text"] for e in history.entries(old)] == ["kept"]
    assert b"mat-khau-cua-toi" not in path.read_bytes()


def test_a_session_that_only_lost_its_connection_is_kept_but_not_listed(history, path):
    lost, plain = history.start(), history.start()
    for session in (lost, plain):
        history.add_trace(session, "connect", {})
    history.add_trace(lost, "lost", {"detail": "ConnectionError", "fatal": False})
    history.finish(lost)
    history.finish(plain)
    assert history.sessions() == []
    assert session_ids(path) == [lost]
    assert [t["kind"] for t in history.trace(lost)] == ["connect", "lost"]


def test_such_a_session_goes_with_its_trace(history, path, monkeypatch):
    now = time.time()
    set_clock(monkeypatch, now - 31 * DAY)
    lost, still_open = history.start(), history.start()
    history.add_trace(lost, "lost", {"detail": "x", "fatal": True})
    history.finish(lost)
    set_clock(monkeypatch, now)
    new = history.start()
    assert session_ids(path) == [still_open, new]


class Rig:
    """A recorder whose writes are done when `written` returns."""

    def __init__(self, history):
        self.warnings = 0
        self.writer = ThreadPoolExecutor(1)
        self.recorder = Recorder(history, self.writer, ("s3cret",), self.warn)

    def warn(self):
        self.warnings += 1

    def written(self):
        self.writer.submit(lambda: None).result()


@pytest.fixture
def rig(history):
    rig = Rig(history)
    yield rig
    rig.writer.shutdown()


def test_the_recorder_writes_traces_without_secrets(rig, history):
    rig.recorder.trace("note", {"text": "key s3cret", "deep": [{"s3cret": "\ud800"}]})
    rig.written()
    [trace] = history.traces_since(0)
    assert trace["data"] == {"text": "key [redacted]", "deep": [{"[redacted]": "?"}]}


def test_a_trace_after_its_session_was_deleted_starts_another(rig, history):
    rig.recorder.trace("note", {"text": "before"})
    rig.written()
    history.clear()
    rig.recorder.trace("note", {"text": "after"})
    rig.written()
    assert [t["data"]["text"] for t in history.traces_since(0)] == ["after"]
    rig.recorder.close()  # nothing was said since: it leaves nothing behind
    rig.written()
    assert history.traces_since(0) == []


def test_a_trace_that_cannot_be_stored_ends_only_the_traces(rig, history, caplog):
    rig.recorder.trace("note", {"text": {"a set of private things"}})
    rig.recorder.trace("note", {"text": "x"})
    rig.recorder.record({"type": "transcript", "who": "user", "text": "hi", "typed": True})
    rig.written()
    assert history.traces_since(0) == [] and rig.warnings == 0
    assert history.sessions()[0]["count"] == 1
    assert "TypeError" in caplog.text and "private" not in caplog.text


def test_tracing_never_raises(rig, history):
    loop = []
    loop.append(loop)
    rig.recorder.trace("note", {"text": loop})
    rig.writer.shutdown()
    rig.recorder.trace("note", {"text": "too late"})
    fresh = Rig(history)
    fresh.writer.shutdown()
    fresh.recorder.trace("note", {"text": "too late"})


def test_traces_do_not_wait_for_the_disk(rig, history):
    with history._lock:  # as while something slow is written
        rig.recorder.trace("note", {"text": "x"})
    rig.written()
    assert len(history.traces_since(0)) == 1
