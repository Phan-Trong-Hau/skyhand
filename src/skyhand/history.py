"""Past sessions, kept as text in a private SQLite file.

`History` is the store; its calls block, so the server makes them all on one
thread. `Recorder` turns the events of a live session into entries, and stores the
records of its trace (see trace.py) beside them. Audio, frames, the API key and the
token are never stored.
"""

import json
import logging
import os
import sqlite3
import threading
import time
from collections.abc import Callable
from concurrent.futures import Executor
from contextlib import contextmanager
from pathlib import Path

log = logging.getLogger(__name__)

_MAX_TITLE = 60
TRACE_DAYS = 30  # then a trace goes, and the session's entries stay
_BUSY_TIMEOUT = 1.0  # seconds to wait for another process's lock
_SCHEMA = """
CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,  -- never reused after a delete
    started_at REAL NOT NULL,
    ended_at REAL,
    title TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS entries (
    id INTEGER PRIMARY KEY,
    session_id INTEGER NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
    at REAL NOT NULL,
    kind TEXT NOT NULL,
    data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS entries_of ON entries (session_id);
CREATE TABLE IF NOT EXISTS trace (
    id INTEGER PRIMARY KEY,
    session_id INTEGER NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
    at REAL NOT NULL,
    kind TEXT NOT NULL,
    data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS trace_of ON trace (session_id);
CREATE INDEX IF NOT EXISTS trace_at ON trace (at);
"""


class History:
    """Nothing is touched on disk before the first call."""

    def __init__(self, path: Path):
        self._path = path
        self._database: sqlite3.Connection | None = None
        self._lock = threading.Lock()

    def _open(self) -> sqlite3.Connection:
        if self._database:
            return self._database
        directory = self._path.parent
        directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        directory.chmod(0o700)
        # Made here, so that SQLite never creates it with looser permissions; it
        # gives its journal the same ones.
        os.close(os.open(self._path, os.O_WRONLY | os.O_CREAT, 0o600))
        self._path.chmod(0o600)
        database = sqlite3.connect(self._path, timeout=_BUSY_TIMEOUT, check_same_thread=False)
        try:
            database.execute("PRAGMA foreign_keys = ON")
            database.execute("PRAGMA secure_delete = ON")  # deleted text is overwritten
            database.executescript(_SCHEMA)
        except BaseException:
            database.close()
            raise
        self._database = database
        return database

    @contextmanager
    def _transaction(self):
        with self._lock:
            database = self._open()
            with database:
                yield database

    def start(self) -> int:
        """Begin a session, and drop the traces that are too old."""
        with self._transaction() as database:
            database.execute(
                "DELETE FROM trace WHERE at < ?", (time.time() - TRACE_DAYS * 24 * 3600,)
            )
            # Kept by finish() for a trace alone, which has gone now.
            database.execute(
                "DELETE FROM sessions WHERE ended_at IS NOT NULL "
                "AND id NOT IN (SELECT session_id FROM entries WHERE kind != 'control') "
                "AND id NOT IN (SELECT session_id FROM trace)"
            )
            return database.execute(
                "INSERT INTO sessions (started_at) VALUES (?)", (time.time(),)
            ).lastrowid

    def add(self, session_id: int, kind: str, data: dict) -> bool:
        """Store one entry; False if the session has been deleted."""
        with self._transaction() as database:
            added = database.execute(
                "INSERT INTO entries (session_id, at, kind, data) "
                "SELECT id, ?, ?, ? FROM sessions WHERE id = ?",
                (time.time(), kind, json.dumps(data), session_id),
            ).rowcount
            if added and kind == "user":
                database.execute(
                    "UPDATE sessions SET title = ? WHERE id = ? AND title = ''",
                    (data["text"].strip()[:_MAX_TITLE], session_id),
                )
        return bool(added)

    def add_trace(self, session_id: int, kind: str, data: dict) -> bool:
        """Store one record of the trace; False if the session has been deleted."""
        with self._transaction() as database:
            added = database.execute(
                "INSERT INTO trace (session_id, at, kind, data) "
                "SELECT id, ?, ?, ? FROM sessions WHERE id = ?",
                (time.time(), kind, json.dumps(data), session_id),
            ).rowcount
        return bool(added)

    def finish(self, session_id: int) -> None:
        """Mark the session as ended, or forget it if nothing was said or done.

        Unless its connection was lost: that counts, though it is not listed.
        """
        with self._transaction() as database:
            database.execute(
                "DELETE FROM sessions WHERE id = ? AND id NOT IN "
                "(SELECT session_id FROM entries WHERE kind != 'control') AND id NOT IN "
                "(SELECT session_id FROM trace WHERE kind = 'lost')",
                (session_id,),
            )
            database.execute(
                "UPDATE sessions SET ended_at = ? WHERE id = ?", (time.time(), session_id)
            )

    def sessions(self, limit: int = 100) -> list[dict]:
        """The newest first; those with no entries are left out."""
        with self._transaction() as database:
            rows = database.execute(
                "SELECT s.id, s.started_at, s.ended_at, s.title, count(*) "
                "FROM sessions s JOIN entries e ON e.session_id = s.id AND e.kind != 'control' "
                "GROUP BY s.id ORDER BY s.id DESC LIMIT ?",
                (limit,),
            ).fetchall()
        names = ("id", "started_at", "ended_at", "title", "count")
        return [dict(zip(names, row, strict=True)) for row in rows]

    def entries(self, session_id: int) -> list[dict]:
        with self._transaction() as database:
            rows = database.execute(
                "SELECT at, kind, data FROM entries WHERE session_id = ? ORDER BY id",
                (session_id,),
            ).fetchall()
        return [{"at": at, "kind": kind, "data": json.loads(data)} for at, kind, data in rows]

    def trace(self, session_id: int) -> list[dict]:
        """The session's trace, oldest first; empty also if there is no such session."""
        with self._transaction() as database:
            rows = database.execute(
                "SELECT at, kind, data FROM trace WHERE session_id = ? ORDER BY id",
                (session_id,),
            ).fetchall()
        return [{"at": at, "kind": kind, "data": json.loads(data)} for at, kind, data in rows]

    def traces_since(self, at: float) -> list[dict]:
        """The traces of all sessions from that time on, oldest first."""
        with self._transaction() as database:
            rows = database.execute(
                "SELECT session_id, at, kind, data FROM trace WHERE at >= ? ORDER BY id", (at,)
            ).fetchall()
        return [
            {"session_id": session, "at": at, "kind": kind, "data": json.loads(data)}
            for session, at, kind, data in rows
        ]

    def delete(self, session_id: int) -> bool:
        with self._transaction() as database:
            found = database.execute("DELETE FROM sessions WHERE id = ?", (session_id,)).rowcount
        return bool(found)

    def clear(self) -> None:
        """Delete everything, even from a file too damaged to open."""
        try:
            with self._transaction() as database:
                database.execute("DELETE FROM sessions")
        except sqlite3.DatabaseError as exc:
            # Exactly this class means corruption; a lock or a full disk is a subclass.
            if type(exc) is not sqlite3.DatabaseError:
                raise
            self.close()
            self._path.unlink()
            self._path.with_name(self._path.name + "-journal").unlink(missing_ok=True)

    def close(self) -> None:
        with self._lock:
            if self._database:
                self._database.close()
                self._database = None


class Recorder:
    """Records one connection's events without ever blocking the caller.

    The deltas of a turn are joined into one entry. After a storage failure,
    `warn` is called once (from the writing thread) and recording ends.
    """

    def __init__(
        self,
        history: History,
        writer: Executor,  # one thread, so that writes keep their order
        secrets: tuple[str, ...],
        warn: Callable[[], None],
    ):
        self._history = history
        self._writer = writer
        self._secrets = tuple(secret for secret in secrets if secret)
        self._warn = warn
        self._session: int | None = None  # set by the writer; forget() reads it
        self._failed = False  # the writer's alone
        self._trace_failed = False
        self._lines: dict[str, str] = {}  # who -> what they have said, oldest first
        self._asked: dict[str, dict] = {}  # call id -> the request awaiting an answer
        self._interrupted = False
        self._submit(self._start)

    def record(self, event: dict | bytes) -> None:
        if isinstance(event, bytes):
            return
        match event["type"]:
            case "transcript" if event.get("typed"):
                self._flush()
                self._add(event["who"], {"text": event["text"].strip()})
            case "transcript":
                who = event["who"]
                self._lines[who] = self._lines.get(who, "") + event["text"]
            case "interrupted":
                self._interrupted = True
                self._flush("model")  # the user is still speaking
            case "turn_complete":
                # After an interruption it ends the reply, not what cut it short.
                self._flush("model" if self._interrupted else None)
                self._interrupted = False
            case "confirm_request":
                self._asked[event["id"]] = {"name": event["name"], "args": event["args"]}
            case "confirm_closed":
                if request := self._asked.pop(event["id"], None):
                    self._flush()
                    self._add("confirm", {**request, "allowed": event["allowed"]})
            case "armed" if not event["value"]:  # by the bridge: a stop word, unless it says
                self.record_control(False, event.get("by", "word"), False)
            case "action":
                self._flush()
                self._add("action", {key: event[key] for key in ("name", "args", "result")})

    def record_control(self, on: bool, by: str, acting: bool) -> None:
        """Control went on or off. acting: during or just after an action, which may have done it.

        Speech under way is not cut in two for it, so it comes before that line.
        """
        self._add("control", {"on": on, "by": by, **({"acting": True} if acting else {})})

    def trace(self, kind: str, data: dict) -> None:
        """Store one record of the trace. Never raises: a failure ends only the traces."""
        if self._trace_failed:
            return
        try:
            self._submit(self._write_trace, kind, self._clean(data))
        except Exception as exc:  # noqa: BLE001 - the message may hold what was said
            self._end_traces(exc)

    def forget(self, session_id: int | None = None) -> None:
        """Drop unwritten speech before session_id, or everything, is deleted."""
        if session_id is None or session_id == self._session:
            self._lines.clear()

    def close(self) -> None:
        self._flush()
        self._submit(self._finish)

    def _flush(self, only: str | None = None) -> None:
        for who in [only] if only else list(self._lines):
            if text := self._lines.pop(who, "").strip():
                self._add(who, {"text": text})

    def _add(self, kind: str, data: dict) -> None:
        self._submit(self._write, kind, self._clean(data))

    def _clean(self, value):
        """Take out the secrets, and what cannot be encoded."""
        if isinstance(value, str):
            for secret in self._secrets:
                value = value.replace(secret, "[redacted]")
            return value.encode("utf-8", "replace").decode()
        if isinstance(value, dict):
            return {self._clean(key): self._clean(item) for key, item in value.items()}
        if isinstance(value, (list, tuple)):
            return [self._clean(item) for item in value]
        return value

    def _submit(self, job: Callable, *args) -> None:
        self._writer.submit(self._run, job, *args)

    def _run(self, job: Callable, *args) -> None:
        if self._failed:
            return
        try:
            job(*args)
        except Exception as exc:  # noqa: BLE001 - the message may hold what was said
            self._failed = True
            log.warning("history not saved: %s", type(exc).__name__)
            self._warn()

    def _start(self) -> None:
        self._session = self._history.start()

    def _write(self, kind: str, data: dict) -> None:
        self._store(self._history.add, kind, data)

    def _write_trace(self, kind: str, data: dict) -> None:
        if self._trace_failed:
            return
        try:
            self._store(self._history.add_trace, kind, data)
        except Exception as exc:  # noqa: BLE001 - the message may hold what was said
            self._end_traces(exc)

    def _end_traces(self, exc: Exception) -> None:
        self._trace_failed = True
        log.warning("trace not saved: %s", type(exc).__name__)

    def _store(self, add: Callable[[int, str, dict], bool], kind: str, data: dict) -> None:
        if not add(self._session, kind, data):  # deleted while live
            self._start()
            add(self._session, kind, data)

    def _finish(self) -> None:
        self._history.finish(self._session)
