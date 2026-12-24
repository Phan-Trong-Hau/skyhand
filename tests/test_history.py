import sqlite3
import stat

import pytest

from skyhand.history import History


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
