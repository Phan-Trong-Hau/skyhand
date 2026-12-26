"""Measure how often Skyhand completes the tasks of eval/tasks.json, on a test page of its own.

This moves the REAL mouse and keyboard, so it only runs with
--yes-control-my-mouse, and it stops for good at the first doubt.

What can be checked. Wayland tells no program where a window is, which one has
the focus, or what lies under the pointer. A web page, however, is told of the
input that reaches it, so the test page is asked instead:
- It must report, several times a second, that it is fullscreen, visible and focused.
- Before a click, drag or scroll the pointer is only moved there, and the page must
  report it at that very spot. A drag needs both of its ends confirmed.
- Before typing or a shortcut, Shift alone is pressed, and the page must report it.
- Only listed keys are sent: the desktop acts on others (Alt+Tab, Super) whatever
  window has the focus.
- Afterwards the page must have received everything that was sent.

The limit: between the confirmation and the click or key itself some 0.1 s pass.
A window that opens on top in that moment gets the input, and it is noticed only
afterwards. Moving the pointer is itself not confirmed beforehand.

Each run is kept in a folder of its own in eval/runs, also one that was stopped: the
result.json that eval_report.py reads, and trace.db, a history as the app's, where the
session of a result is its attempt.
"""

import argparse
import asyncio
import hashlib
import json
import math
import os
import secrets
import signal
import socket
import string
import subprocess
import sys
import time
import unicodedata
from collections import Counter
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from contextlib import nullcontext, suppress
from dataclasses import asdict, dataclass
from pathlib import Path

import uvicorn
from eval_report import show
from evdev import ecodes
from evdev.uinput import UInputError
from fastapi import FastAPI, Request, WebSocket
from fastapi.responses import FileResponse, JSONResponse
from starlette.websockets import WebSocketDisconnect

from skyhand.__main__ import configure_logging, server_options
from skyhand.aim import Aim, gemini_aim
from skyhand.config import ConfigError, Settings, load_settings, replace_file
from skyhand.history import History, Recorder
from skyhand.input import Aborted, Desktop, key_code, open_desktop
from skyhand.live import LiveBridge, gemini_connect
from skyhand.safety import Guard
from skyhand.server import OVERVIEW_TAG, _Gate, _only
from skyhand.trace import Tracer

_ROOT = Path(__file__).resolve().parent.parent
_FILES = _ROOT / "eval"
_RUNS = _FILES / "runs"
_FLAG = "--yes-control-my-mouse"
_LANGUAGE, _LEVEL = "vi", "needed"  # as the tasks are; the level: see Evaluation

TASK_SECONDS = 40
TASK_ACTIONS = 12
RUN_SECONDS = 20 * 60
RUN_ACTIONS = 200
SETUP_SECONDS = 5 * 60  # for the user to share the screen and start
COUNTDOWN_SECONDS = 3  # for the user to let go of the mouse
CONNECT_SECONDS = 15
CONFIRM_SECONDS = 0.7  # for the page to report input
STALE_SECONDS = 1.0  # a page silent for longer is no longer trusted
SCENE_SECONDS = 0.5  # until the captured picture surely shows a new scene
LOOK_SECONDS = 1.0  # for the model to get a picture of it
HOLD_SECONDS = 1.0  # an outcome must last this long
GIVE_UP_SECONDS = 4.0  # after the model's turn ends without the outcome
_POLL = 0.01
_EDGE = 5  # per mille; panels and hot corners live at the screen's edges
_NEAR = 6  # per mille between where the pointer was sent and where the page saw it
_ASIDE = 20

# How a browser names the keys that may be sent.
DOM_KEYS = {
    **{getattr(ecodes, f"KEY_{c}"): f"Key{c}" for c in string.ascii_uppercase},
    **{getattr(ecodes, f"KEY_{n}"): f"Digit{n}" for n in string.digits},
    ecodes.KEY_LEFTCTRL: "ControlLeft",
    ecodes.KEY_LEFTSHIFT: "ShiftLeft",
    ecodes.KEY_ENTER: "Enter",
    ecodes.KEY_TAB: "Tab",
    ecodes.KEY_SPACE: "Space",
    ecodes.KEY_BACKSPACE: "Backspace",
    ecodes.KEY_HOME: "Home",
    ecodes.KEY_END: "End",
    ecodes.KEY_PAGEUP: "PageUp",
    ecodes.KEY_PAGEDOWN: "PageDown",
    ecodes.KEY_UP: "ArrowUp",
    ecodes.KEY_DOWN: "ArrowDown",
    ecodes.KEY_LEFT: "ArrowLeft",
    ecodes.KEY_RIGHT: "ArrowRight",
}
_CTRL, _SHIFT = ecodes.KEY_LEFTCTRL, ecodes.KEY_LEFTSHIFT
# Alone these stay in the page; Enter must be declared by the task.
_PLAIN = set(DOM_KEYS) - {_CTRL, _SHIFT, ecodes.KEY_ENTER}
_SAFE_CHORDS = (
    {frozenset({key}) for key in _PLAIN}
    | {frozenset({_CTRL, key}) for key in (ecodes.KEY_A, ecodes.KEY_C, ecodes.KEY_Z)}
    | {frozenset({_SHIFT, ecodes.KEY_TAB})}
)


def load_tasks(path: Path = _FILES / "tasks.json") -> tuple[dict, list[dict]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    return data["scenes"], data["tasks"]


def tasks_hash() -> str:
    """Of all that makes a task what it is: another page may be easier."""
    digest = hashlib.sha256()
    for name in ("tasks.json", "page.html", "page.js"):
        digest.update(hashlib.sha256((_FILES / name).read_bytes()).digest())
    return f"sha256:{digest.hexdigest()}"


def commit() -> tuple[str, bool]:
    """The commit that is checked out, and whether anything has changed since."""

    def git(*args: str) -> str:
        command = ["git", "-C", str(_ROOT), *args]
        return subprocess.run(command, capture_output=True, text=True, check=True).stdout.strip()

    try:
        return git("rev-parse", "--short", "HEAD"), bool(git("status", "--porcelain"))
    except (OSError, subprocess.CalledProcessError):
        return "unknown", True


def _nfc(value: object) -> object:
    return unicodedata.normalize("NFC", value) if isinstance(value, str) else value


def matches(expect: dict, state: dict) -> bool:
    """Whether the page is in the expected state, with nothing else changed on it.

    Scrolling is only compared where expected: a row must be readable in full.
    """
    if not state or state["events"] != expect.get("events", []):
        return False
    fields = {name: _nfc(value) for name, value in state["fields"].items()}
    if fields != {name: _nfc(value) for name, value in expect.get("fields", {}).items()}:
        return False
    if state["drops"] != expect.get("drops", {}):
        return False
    for name, row in expect.get("scroll", {}).items():
        first, last = state["scroll"].get(name, (None, None))
        if first is None or not first <= row <= last:
            return False
    return True


class Stop:
    """Ends the whole run, once and for good."""

    def __init__(self, guard: Guard):
        self.guard = guard
        self.reason: str | None = None

    def trip(self, reason: str) -> None:
        self.guard.stop()
        if self.reason is None:
            self.reason = reason


class Page:
    """What the test page reports. Input it did not get from us is the user's."""

    def __init__(self, stop: Stop):
        self._stop = stop
        self._send: Callable[[dict], None] | None = None
        self._covers = False  # it is fullscreen, visible and focused
        self._seen = -math.inf  # when it last said so
        self._expected: Counter[str] = Counter()  # input sent, not yet reported
        self.watching = False  # from the user's start to the end
        self.ready = asyncio.Event()
        self.on_frame: Callable[[bytes, bytes | None], None] | None = None
        self.overview: bytes | None = None  # the small copy of the frame about to come
        self.pointer: tuple[float, float] | None = None
        self.wheels = 0
        self.state: dict = {}
        self._task: int | None = None

    @property
    def attached(self) -> bool:
        return self._send is not None

    def attach(self, send: Callable[[dict], None]) -> None:
        self._send = send

    def detach(self) -> None:
        self._send, self._covers = None, False
        if self.watching:  # before the start the user may simply reload it
            self._stop.trip("the test page was closed or lost its connection")

    def send(self, message: dict) -> None:
        if self._send:
            self._send(message)

    def show(self, task: int, elements: list[dict]) -> None:
        self._task, self.state = task, {}
        self._expected.clear()
        self.send({"type": "scene", "task": task, "elements": elements})

    def ok(self) -> bool:
        return self._covers and time.monotonic() - self._seen <= STALE_SECONDS

    def expect(self, *inputs: str) -> None:
        self._expected.update(inputs)

    def all_received(self) -> bool:
        return not self._expected.total()

    def frame(self, jpeg: bytes) -> None:
        overview, self.overview = self.overview, None
        # Anything but this page on the screen is not for the model to see.
        if self.on_frame and self.ok():
            self.on_frame(jpeg, overview)

    def receive(self, message: object) -> None:
        if not isinstance(message, dict):
            return
        kind = message.get("type")
        if kind == "status":
            self._covers, self._seen = message.get("ok") is True, time.monotonic()
            if self.watching and not self._covers:
                self._stop.trip("the test page is no longer full screen or lost the focus")
        elif kind == "ready" and self.ok():
            self.watching = True  # already in the countdown: the page says any key stops
            self.ready.set()
        elif kind == "pointer":
            x, y = message.get("x"), message.get("y")
            if isinstance(x, (int, float)) and isinstance(y, (int, float)):
                self.pointer = (x, y)
        elif kind == "wheel":
            self.wheels += 1
        elif kind == "down":
            self._input("down", "you clicked the mouse")
        elif kind == "key" and isinstance(message.get("code"), str):
            self._input(message["code"], "you pressed a key")
        elif kind == "state" and message.get("task") == self._task is not None:
            parts = {"events": list, "fields": dict, "drops": dict, "scroll": dict}
            if all(isinstance(message.get(name), type_) for name, type_ in parts.items()):
                self.state = {name: message[name] for name in parts}

    def _input(self, name: str, reason: str) -> None:
        if self._expected[name] > 0:
            self._expected[name] -= 1
        elif self.watching:
            self._stop.trip(reason)


def _never() -> bool:
    return False


def _chord(keys: list[str]) -> frozenset[int] | None:
    try:
        return frozenset(key_code(key) for key in keys)
    except ValueError:
        return None


class PageDesktop:
    """A Desktop that only acts where the test page confirms it gets the input."""

    def __init__(self, inner: Desktop, page: Page, stop: Stop):
        self._inner, self._page, self._stop = inner, page, stop
        self._used = 0
        self._chords = _SAFE_CHORDS
        self.windows = inner.windows
        self.monitors = inner.monitors
        self.busy = False

    def allow(self, approve: list[dict]) -> None:
        """Set the keys the current task declares, on top of the safe ones."""
        declared = {_chord(c["args"]["keys"]) for c in approve if c["name"] == "press_keys"}
        self._chords = _SAFE_CHORDS | declared

    async def sleep(self, seconds: float) -> None:
        await self._inner.sleep(seconds)

    def release_all(self) -> None:
        self._inner.release_all()

    async def calibrate(self) -> None:
        """Check that the pointer lands where it is sent, before anything is pressed."""
        for x, y in ((150, 200), (850, 800), (500, 500)):
            await self.move(x, y)

    async def move(self, x: int, y: int, abort=_never) -> None:
        await self._act(self._point, x, y, abort)

    async def click(self, x: int, y: int, button="left", count=1, abort=_never) -> None:
        async def click(abort):
            await self._point(x, y, abort)
            self._page.expect(*["down"] * count)
            await self._inner.click(x, y, button, count, abort=abort)
            await self._received(abort)

        await self._act(click, abort)

    async def drag(self, x1: int, y1: int, x2: int, y2: int, abort=_never) -> None:
        async def drag(abort):
            await self._point(x2, y2, abort)
            await self._point(x1, y1, abort)
            self._page.expect("down")
            await self._inner.drag(x1, y1, x2, y2, abort=abort)
            await self._received(abort)

        await self._act(drag, abort)

    async def scroll(self, x: int, y: int, dy: int, abort=_never) -> None:
        async def scroll(abort):
            await self._point(x, y, abort)
            before = self._page.wheels
            await self._inner.scroll(x, y, dy, abort=abort)
            if dy:  # the browser may merge steps, so they are not counted
                await self._until(lambda: self._page.wheels > before, abort)

        await self._act(scroll, abort)

    async def type_text(self, text: str, abort=_never, **more) -> None:
        async def paste(abort):
            await self._has_keyboard(abort)
            self._page.expect("ControlLeft", "KeyV")
            await self._inner.type_text(text, abort=abort, **more)
            await self._received(abort)

        await self._act(paste, abort)

    async def press(self, keys: list[str], abort=_never, **more) -> None:
        async def press(abort):
            chord = _chord(keys)
            if chord not in self._chords:
                self._fail("the model wants keys that may act outside the test page")
            await self._has_keyboard(abort)
            self._page.expect(*(DOM_KEYS[code] for code in chord))
            await self._inner.press(keys, abort=abort, **more)
            await self._received(abort)

        await self._act(press, abort)

    async def _act(self, action, *args) -> None:
        *args, abort = args

        def lost() -> bool:
            if not self._page.ok():
                self._stop.trip("the test page does not answer or no longer covers the screen")
            return self._stop.reason is not None or abort()

        if lost():
            raise Aborted
        if self._used >= RUN_ACTIONS:
            self._fail(f"all {RUN_ACTIONS} actions of the run are used up")
        self._used += 1
        self.busy = True
        try:
            await action(*args, lost)
        finally:
            self.busy = False

    def _fail(self, reason: str) -> None:
        self._stop.trip(reason)
        raise Aborted

    async def _point(self, x: int, y: int, abort) -> None:
        """Move there, and return only if the page sees the pointer at that spot."""
        if not all(_EDGE <= v <= 1000 - _EDGE for v in (x, y)):
            self._fail("the model wants to act at the very edge of the screen")
        # From the side, as a pointer that does not move is not reported.
        await self._inner.move(x + (_ASIDE if x < 500 else -_ASIDE), y, abort=abort)
        self._page.pointer = None

        def there() -> bool:
            return self._page.pointer is not None and all(
                abs(seen - sent) <= _NEAR
                for seen, sent in zip(self._page.pointer, (x, y), strict=True)
            )

        await self._inner.move(x, y, abort=abort)
        await self._until(there, abort, "the pointer is not at its place on the test page")

    async def _has_keyboard(self, abort) -> None:
        self._page.expect("ShiftLeft")
        await self._inner.press(["shift"], abort=abort)
        await self._received(abort)

    async def _received(self, abort) -> None:
        await self._until(self._page.all_received, abort)

    async def _until(self, done, abort, reason="the test page did not receive the action") -> None:
        deadline = time.monotonic() + CONFIRM_SECONDS
        while not done():
            if abort():
                raise Aborted
            if time.monotonic() > deadline:
                self._fail(reason)
            await asyncio.sleep(_POLL)
        if abort():
            raise Aborted


@dataclass
class Result:
    id: str
    passed: bool
    seconds: float | None = None  # from the command to the outcome
    why: str = ""
    session: int | None = None  # its trace in trace.db
    actions: int = 0


class RunFolder:
    """What is kept of one run. A failure to write is said, and changes nothing else."""

    def __init__(self, settings: Settings, total: int):
        """Raises OSError if there can be no folder."""
        now = time.time()
        name, dirty = commit()
        self.model = settings.model
        self._about = {
            "schema": 1,
            "commit": name,
            "dirty": dirty,
            "model": settings.model,
            "language": _LANGUAGE,
            "level": _LEVEL,
            "tasks_hash": tasks_hash(),
            "started_at": now,
            "total": total,
        }
        self.path = _RUNS / f"{time.strftime('%Y%m%d-%H%M%S', time.localtime(now))}-{name}"
        _RUNS.mkdir(parents=True, exist_ok=True)
        self.path.mkdir(mode=0o700)
        self._secrets = (settings.api_key,)
        self._history = History(self.path / "trace.db")
        # As in the server: one thread, so that a slow disk delays no input and no stop.
        self._writer = ThreadPoolExecutor(max_workers=1, thread_name_prefix="history")
        self._traces = True

    def recorder(self) -> Recorder:
        """For the next attempt, whose session is numbered as the attempts are, from 1."""
        return Recorder(self._history, self._writer, self._secrets, self._warn)

    def _warn(self) -> None:  # called on the writing thread
        if self._traces:
            self._traces = False
            print(f"The traces cannot be written to {self.path}.", file=sys.stderr)

    def save(self, results: list[Result], stopped: str | None) -> dict:
        """Write what is left to write. Only once nothing can act any more: it may block."""
        self._writer.shutdown()
        self._history.close()
        kept = [asdict(result) for result in results]
        if not self._traces:
            kept = [{**result, "session": None} for result in kept]
        run = {**self._about, "stopped": stopped, "results": kept}
        file = self.path / "result.json"
        try:
            replace_file(file, json.dumps(run, ensure_ascii=False, indent=1).encode())
        except OSError as exc:
            print(f"Not written: {file} ({type(exc).__name__})", file=sys.stderr)
        return run


def _same_call(declared: dict, name: str, args: dict) -> bool:
    if declared["name"] != name:
        return False
    if name == "press_keys":
        return _chord(declared["args"]["keys"]) == _chord(args["keys"])
    return declared["args"] == args


class _Attempt:
    """One task on one new connection, so nothing carries over between tasks."""

    def __init__(
        self,
        connect,
        desktop: PageDesktop,
        guard: Guard,
        task: dict,
        folder: RunFolder | None,
        aim: Aim | None = None,
    ):
        self._approve = list(task.get("approve", []))
        self.connected = asyncio.Event()
        self.lost: str | None = None  # why the session is over
        self.refused = False  # the command was not accepted
        self.actions = 0
        self.turn_over = False  # the model has said nothing since its turn ended
        self.last_event = -math.inf
        self.bridge = LiveBridge(
            connect,
            desktop,
            guard,
            self._emit,
            language=_LANGUAGE,
            model=folder.model if folder else "",
            aim=aim,
        )
        self.recorder = folder.recorder() if folder else None
        if self.recorder:
            self.bridge.tracer = Tracer(self.recorder.trace)

    async def _emit(self, event: dict | bytes) -> None:
        kind = "audio" if isinstance(event, bytes) else event["type"]
        self.last_event = time.monotonic()
        if kind == "turn_complete":
            self.turn_over = True
        elif kind in ("audio", "transcript"):
            self.turn_over = False
        if kind == "status":
            if event["state"] == "connected":
                self.connected.set()
            elif event["state"] == "error":
                self.lost = event["detail"]
        elif kind == "action":
            self.actions += 1
        elif kind == "text_refused":
            self.refused = True
        elif kind == "confirm_request":
            name, args = event["name"], event["args"]
            found = next((c for c in self._approve if _same_call(c, name, args)), None)
            if found:  # each is good for one approval
                self._approve.remove(found)
            self.bridge.confirm(event["id"], found is not None)
        if self.recorder:
            self.recorder.record(event)


class Evaluation:
    def __init__(
        self,
        connect,
        desktop: PageDesktop,
        page: Page,
        stop: Stop,
        tasks,
        scenes,
        folder: RunFolder | None = None,
        aim: Aim | None = None,
    ):
        self._folder, self._aim = folder, aim
        self._connect, self._desktop, self._page, self._stop = connect, desktop, page, stop
        self._tasks, self._scenes = tasks, scenes
        self._deadline = math.inf
        # Nobody is there to approve each click; the desktop above confirms with the
        # page where every one goes.
        stop.guard.level = _LEVEL
        self.results: list[Result] = []

    async def run(self) -> None:
        """Run the tasks in order. One cut short by a stop is not scored."""
        self._deadline = time.monotonic() + RUN_SECONDS
        for number, task in enumerate(self._tasks, 1):
            if self._over():
                return
            result = await self._attempt(number, task)
            if self._stop.reason is not None or result is None:
                return
            self.results.append(result)
            print(f"[{number}/{len(self._tasks)}] {_line(result)}", flush=True)

    def _over(self) -> bool:
        if time.monotonic() >= self._deadline:
            self._stop.trip("the time for the whole run is over")
        elif not self._page.ok():
            self._stop.trip("the test page does not answer or no longer covers the screen")
        return self._stop.reason is not None

    async def _attempt(self, number: int, task: dict) -> Result | None:
        self._page.show(number, self._scenes[task["scene"]])
        self._desktop.allow(task.get("approve", []))
        attempt = _Attempt(
            self._connect, self._desktop, self._stop.guard, task, self._folder, self._aim
        )
        bridge = attempt.bridge
        frames: set[asyncio.Task] = set()

        async def pass_on(jpeg: bytes, overview: bytes | None) -> None:
            if overview:
                bridge.overview(overview)
            await bridge.frame(jpeg)

        def on_frame(jpeg: bytes, overview: bytes | None) -> None:
            sending = asyncio.create_task(pass_on(jpeg, overview))
            frames.add(sending)
            sending.add_done_callback(frames.discard)

        # First, so that no picture of the previous scene reaches this model.
        await self._wait(CONFIRM_SECONDS, attempt, lambda: self._page.state)
        if not self._page.state:
            self._stop.trip("the test page could not show the next task")
        await self._wait(SCENE_SECONDS, attempt, _never)
        if self._stop.reason is not None:
            return None
        result = None
        running = asyncio.create_task(bridge.run())
        self._page.on_frame = on_frame
        try:
            await self._wait(CONNECT_SECONDS, attempt, attempt.connected.is_set)
            if not attempt.connected.is_set():
                self._stop.trip("could not connect to Gemini")
            await self._wait(LOOK_SECONDS, attempt, _never)
            if self._stop.reason is not None:
                return None
            result = await self._watch(task, attempt)
            return result
        finally:
            self._stop.guard.stop()  # first: nothing may act while this waits
            self._page.on_frame = None
            await bridge.close()
            await asyncio.gather(running, return_exceptions=True)
            if attempt.recorder:  # after the bridge, whose last events belong to the attempt
                attempt.recorder.close()
            if result:  # now, as an outcome shows before its action is reported
                result.session, result.actions = number, attempt.actions

    async def _wait(self, seconds: float, attempt: _Attempt, done) -> None:
        end = time.monotonic() + seconds
        while time.monotonic() < end and not done() and not self._lost(attempt):
            await asyncio.sleep(_POLL)

    def _lost(self, attempt: _Attempt) -> bool:
        if attempt.lost is not None:
            self._stop.trip(f"lost the connection to Gemini: {attempt.lost}")
        return self._over()

    async def _watch(self, task: dict, attempt: _Attempt) -> Result | None:
        """Give the command and wait for the outcome on the page."""
        # No await between the check in _wait and this.
        self._stop.guard.arm()
        started = time.monotonic()
        await attempt.bridge.text(task["command"])
        attempt.turn_over = False  # the bridge's own marks around the command
        matched: float | None = None
        while not self._lost(attempt):
            now = time.monotonic()
            if not matches(task["expect"], self._page.state):
                matched = None
            elif matched is None:
                matched = now
            if matched is not None:
                if now - matched >= HOLD_SECONDS and not self._desktop.busy:
                    return Result(task["id"], True, matched - started)
            elif why := self._failure(attempt, now - started):
                return Result(task["id"], False, None, f"{why}; {_seen(self._page.state)}")
            await asyncio.sleep(_POLL)
        return None

    def _failure(self, attempt: _Attempt, elapsed: float) -> str | None:
        if attempt.refused:
            return "the command was not accepted"
        if elapsed > TASK_SECONDS:
            return f"over {TASK_SECONDS} seconds"
        if self._desktop.busy:
            return None
        if attempt.actions >= TASK_ACTIONS:
            return f"all {TASK_ACTIONS} actions used up"
        if attempt.turn_over and time.monotonic() - attempt.last_event > GIVE_UP_SECONDS:
            return "the model stopped before the page had the right result"
        return None


def _seen(state: dict) -> str:
    """What the page shows, to tell a wrong click from none."""
    parts = {
        name: state[name] for name in ("events", "fields", "drops", "scroll") if state.get(name)
    }
    return (
        f"the page has {json.dumps(parts, ensure_ascii=False)}"
        if parts
        else "the page has not changed"
    )


def _line(result: Result) -> str:
    if result.passed:
        return f"PASS  {result.id}  {result.seconds:.1f} s"
    return f"FAIL  {result.id}  ({result.why})"


def create_app(settings: Settings, page: Page, stop: Stop, token: str) -> FastAPI:
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(_Gate, port=settings.port)
    origins = {f"http://127.0.0.1:{settings.port}", f"http://localhost:{settings.port}"}

    @app.get("/")
    async def index() -> FileResponse:
        return FileResponse(_FILES / "page.html", headers={"cache-control": "no-store"})

    @app.get("/page.js")
    async def script() -> FileResponse:
        return FileResponse(_FILES / "page.js", headers={"cache-control": "no-store"})

    # As in the app, and on its port, so the same keyboard shortcut works.
    @app.post("/api/stop", response_model=None)
    async def api_stop(request: Request) -> dict | JSONResponse:
        given = request.headers.getlist("origin")
        if given and not _only(given, origins):
            return JSONResponse({"ok": False}, status_code=403)
        stop.trip("asked to stop (/api/stop)")
        return {"ok": True}

    @app.websocket("/ws")
    async def connect(websocket: WebSocket) -> None:
        given = websocket.query_params.getlist("token")
        allowed = (
            _only(websocket.headers.getlist("origin"), origins)
            and len(given) == 1
            and secrets.compare_digest(given[0].encode(), token.encode())
        )
        if not allowed or page.attached:
            await websocket.close(1008)
            return
        outbox: asyncio.Queue[dict] = asyncio.Queue()
        page.attach(outbox.put_nowait)
        sender = None
        try:
            await websocket.accept()
            sender = asyncio.create_task(_send_from(outbox, websocket))
            await _receive_from(websocket, page)
        finally:
            page.detach()
            if sender:
                sender.cancel()

    return app


async def _send_from(outbox: asyncio.Queue, websocket: WebSocket) -> None:
    with suppress(WebSocketDisconnect, RuntimeError):  # the receiver reports the loss
        while True:
            await websocket.send_json(await outbox.get())


async def _receive_from(websocket: WebSocket, page: Page) -> None:
    while True:
        message = await websocket.receive()
        if message["type"] == "websocket.disconnect":
            return
        if data := message.get("bytes"):
            if data.startswith(b"\xff\xd8\xff"):
                page.frame(data)
            elif data[0] == OVERVIEW_TAG:  # checked by the bridge
                page.overview = data[1:]
        elif text := message.get("text"):
            with suppress(ValueError, RecursionError):
                page.receive(json.loads(text))


class _Server(uvicorn.Server):
    def capture_signals(self):
        return nullcontext()  # _Session.run handles them


def bind(settings: Settings) -> socket.socket:
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        listener.bind((settings.host, settings.port))
    except OSError:
        listener.close()
        raise
    return listener


class _Session:
    """The server, the page and the run; what is done stays readable after Ctrl+C."""

    def __init__(
        self,
        settings: Settings,
        desktop: Desktop,
        tasks: list[dict],
        scenes: dict,
        folder: RunFolder | None = None,
    ):
        self.stop = Stop(Guard(TASK_ACTIONS))
        self._settings = settings
        self._page = Page(self.stop)
        self._desktop = PageDesktop(desktop, self._page, self.stop)
        connect = gemini_connect(settings)
        self.evaluation = Evaluation(
            connect,
            self._desktop,
            self._page,
            self.stop,
            tasks,
            scenes,
            folder,
            gemini_aim(settings),
        )

    async def run(self, listener: socket.socket) -> None:
        settings, token = self._settings, secrets.token_urlsafe(24)
        app = create_app(settings, self._page, self.stop, token)
        server = _Server(uvicorn.Config(app, **server_options(settings)))
        loop, this = asyncio.get_running_loop(), asyncio.current_task()

        def end(name: str) -> None:
            self.stop.trip(f"received {name}")
            this.cancel()

        # The default action would skip the cleanup.
        for number in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
            loop.add_signal_handler(number, end, number.name)
        serving = asyncio.create_task(server.serve(sockets=[listener]))
        try:
            print(
                f"Open http://{settings.host}:{settings.port}/#{token} in a browser and do as "
                "the page says.\nTurn on Do Not Disturb first: a notification that pops up at the wrong "
                "moment may get a click.\nTo stop: press any key, click the mouse, or call /api/stop.",
                flush=True,
            )
            await self._measure()
        finally:
            self.stop.guard.stop()
            self._page.watching = False
            self._page.send({"type": "done", "text": "Done. See the result in the terminal."})
            await asyncio.sleep(0.2)  # for the page to hear it
            server.should_exit = True
            await asyncio.gather(serving, return_exceptions=True)

    async def _measure(self) -> None:
        deadline = time.monotonic() + SETUP_SECONDS
        while not self._page.ready.is_set() and self.stop.reason is None:
            if time.monotonic() > deadline:
                self.stop.trip("nobody started it on the test page")
            await asyncio.sleep(0.05)
        begin = time.monotonic() + COUNTDOWN_SECONDS
        while time.monotonic() < begin and self.stop.reason is None:
            await asyncio.sleep(0.05)
        if self.stop.reason is not None:
            return
        with suppress(Aborted):  # the reason is kept
            await self._desktop.calibrate()
        await self.evaluation.run()


def _parse(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        allow_abbrev=False,  # or "--yes" would do as consent
        description="Measure the success rate on a test page. This controls the REAL MOUSE AND "
        "KEYBOARD, sends pictures of the screen to Gemini (which uses API quota) and overwrites the clipboard.",
    )
    parser.add_argument(_FLAG, action="store_true", dest="agreed", help="needed to run")
    parser.add_argument("--only", metavar="ID,ID", help="run only these tasks")
    args = parser.parse_args(argv)
    if not args.agreed:
        parser.error(f"this controls the real mouse and keyboard; add {_FLAG} if you agree")
    return args


def main(argv: list[str] | None = None) -> None:
    args = _parse(argv)
    scenes, tasks = load_tasks()
    if args.only:
        wanted = args.only.split(",")
        if unknown := set(wanted) - {task["id"] for task in tasks}:
            sys.exit(f"No such task: {', '.join(sorted(unknown))}")
        tasks = [task for task in tasks if task["id"] in wanted]
    configure_logging()
    try:
        settings = load_settings(os.environ, _ROOT / ".env")
    except ConfigError as exc:
        sys.exit(str(exc))
    try:
        listener = bind(settings)
    except OSError:
        sys.exit(
            f"Port {settings.port} is in use. Stop Skyhand first (systemctl --user stop skyhand)."
        )
    try:
        folder = RunFolder(settings, len(tasks))
    except OSError as exc:
        listener.close()
        sys.exit(f"Cannot write to {_RUNS} ({type(exc).__name__}), so the run would be lost.")
    try:
        desktop = open_desktop()
    except (PermissionError, UInputError):
        listener.close()
        with suppress(OSError):
            folder.path.rmdir()  # nothing is in it yet
        sys.exit('Cannot open /dev/uinput. See "Access to uinput" in the README.')
    session = _Session(settings, desktop, tasks, scenes, folder)
    try:
        asyncio.run(session.run(listener))
    except (KeyboardInterrupt, asyncio.CancelledError):  # by a signal
        session.stop.trip("Ctrl+C")
    finally:
        desktop.close()
        listener.close()
    run = folder.save(session.evaluation.results, session.stop.reason)
    print(f"\n{show([run])}\n\nKept in {folder.path}")
    sys.exit(session.stop.reason is not None)


if __name__ == "__main__":
    main()
