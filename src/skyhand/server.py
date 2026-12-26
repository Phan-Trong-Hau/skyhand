"""The local web server between the browser and the live bridge.

Any web page can send requests to 127.0.0.1, so nothing is trusted by being
local: the Host must name this server (against DNS rebinding), and the socket
also needs our Origin and the per-process token, as does the history API.
"""

import asyncio
import json
import logging
import secrets
import time
from collections import deque
from collections.abc import Awaitable, Callable
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager, suppress
from pathlib import Path

from fastapi import FastAPI, Request, WebSocket
from fastapi.responses import HTMLResponse, JSONResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles

from . import protocol
from .config import ApiKey, Idle, Settings, read_level, save_level
from .frames import SIZE
from .history import TRACE_DAYS, History, Recorder
from .language import HEARD, VOICES, Hearing, Language
from .live import LiveBridge
from .safety import LEVELS, Guard
from .screen import Grabber, Watcher
from .stats import summarise
from .stop_button import StopButton
from .trace import Tracer
from .windows import Unknown, Windows

log = logging.getLogger(__name__)

MAX_MESSAGE = 1 << 20
_MAX_CONTROL = 4096  # characters; control messages are tiny
_MAX_TYPED = 2000  # characters in a message the user types
_MAX_TYPED_JSON = 12 * _MAX_TYPED + 100  # each may be escaped as \ud83d\ude00
_MAX_AUDIO = 32_000  # bytes: one second of 16 kHz PCM; the page sends ~40 ms
_JPEG_MAGIC = b"\xff\xd8\xff"
_AUDIO_TAG, _FRAME_TAG = 1, 2
OVERVIEW_TAG = 3
_LOOK_TAG = 4  # alone: the page asks for a picture, where it used to send one
_MAX_QUEUE = 200
_SEND_TIMEOUT = 10
_CLOSE_TIMEOUT = 1
_TEARDOWN_TIMEOUT = 15
_QUIET = 2.0  # after a session, whose last click may have landed on the page
# What the page may give as the reason when it turns control off; for the history.
_STOPPED_BY = {"button", "switch", "esc", "monitor"}

_POLICY_VIOLATION, _TOO_BIG, _INTERNAL_ERROR, _TRY_LATER = 1008, 1009, 1011, 1013

_PLACEHOLDERS = {
    "en": "<p>The web page is not built yet: run <code>npm run build</code> in "
    "<code>web/</code>, then restart Skyhand.</p>",
    "vi": "<p>Trang web chưa được dựng: hãy chạy <code>npm run build</code> trong "
    "<code>web/</code>, rồi mở lại Skyhand.</p>",
}

Emit = Callable[[dict | bytes], Awaitable[None]]


def _security_headers(port: int) -> list[tuple[bytes, bytes]]:
    policy = (
        "default-src 'self'; style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data: blob:; "
        f"connect-src 'self' ws://127.0.0.1:{port} ws://localhost:{port}; "
        "frame-ancestors 'none'; object-src 'none'; base-uri 'none'; "
        "worker-src 'self' blob:"
    )
    return [
        (b"content-security-policy", policy.encode()),
        (b"x-content-type-options", b"nosniff"),
        (b"referrer-policy", b"no-referrer"),
        (b"x-frame-options", b"DENY"),
    ]


def _only(values: list[str], allowed: set[str]) -> bool:
    """Exactly one value, and an allowed one; repeated headers are refused."""
    return len(values) == 1 and values[0] in allowed


class _Gate:
    """Checks the Host of every request and adds the security headers."""

    def __init__(self, app, port: int):
        self.app = app
        self.hosts = {f"127.0.0.1:{port}".encode(), f"localhost:{port}".encode()}
        self.headers = _security_headers(port)

    async def __call__(self, scope, receive, send):
        if scope["type"] not in ("http", "websocket"):
            return await self.app(scope, receive, send)
        hosts = [value for name, value in scope["headers"] if name == b"host"]
        allowed = len(hosts) == 1 and hosts[0] in self.hosts
        if scope["type"] == "websocket":
            if allowed:
                return await self.app(scope, receive, send)
            return await send({"type": "websocket.close", "code": _POLICY_VIOLATION, "reason": ""})

        async def add_headers(message):
            if message["type"] == "http.response.start":
                message = {**message, "headers": [*message.get("headers", []), *self.headers]}
            await send(message)

        app = self.app if allowed else PlainTextResponse("bad host", status_code=400)
        await app(scope, receive, add_headers)


class _Client:
    """One connected page and the messages waiting to be sent to it."""

    def __init__(self, guard: Guard):
        self.guard = guard
        self.outbox: deque[str | bytes] = deque()
        self.ready = asyncio.Event()
        self.failed = asyncio.Event()  # it cannot keep up; drop the connection
        self.closed = False
        self.bridge: LiveBridge | None = None
        self.recorder: Recorder | None = None
        self.watcher: Watcher | None = None  # if the server captures the screen

    def show_screen(self, watching: bool, many: bool) -> None:
        """Tell the page what the watcher says. More than one output ends control."""
        self.push(protocol.screen(watching, many))
        if many:
            was_on = self.guard.armed
            self.guard.stop()
            self.show_control(was_on, "monitor")

    async def emit(self, item: dict | bytes) -> None:
        """What the bridge calls. It never waits for the browser."""
        self.push(item)

    def show_control(self, was_on: bool, by: str) -> None:
        """Tell the page whether control is on, and the history what changed it."""
        on = self.guard.armed
        self.push(protocol.armed(on))
        if on != was_on and self.recorder:
            acting = bool(self.bridge and self.bridge.may_be_the_model())
            self.recorder.record_control(on, by, acting and not on)

    def push(self, item: dict | bytes) -> None:
        if self.closed:
            return
        if not isinstance(item, bytes):
            item = json.dumps(item)
        if len(self.outbox) >= _MAX_QUEUE:
            oldest = next((n for n, old in enumerate(self.outbox) if isinstance(old, bytes)), None)
            if oldest is not None:
                del self.outbox[oldest]
            elif isinstance(item, bytes):
                return
            else:  # events may not be lost, so the page can no longer be trusted
                self.fail()
                return
        self.outbox.append(item)
        self.ready.set()

    def fail(self) -> None:
        self.closed = True
        self.outbox.clear()
        self.guard.release()  # at once: the teardown may not run for a while
        self.failed.set()

    async def send_from(self, socket: WebSocket) -> None:
        while True:
            await self.ready.wait()
            self.ready.clear()
            while self.outbox:
                item = self.outbox.popleft()
                send = socket.send_bytes if isinstance(item, bytes) else socket.send_text
                async with asyncio.timeout(_SEND_TIMEOUT):
                    await send(item)


def _size(text: str) -> int:
    if len(text) > MAX_MESSAGE:
        return len(text)
    return len(text.encode("utf-8", "surrogatepass"))


async def _receive_from(
    socket: WebSocket, client: _Client, bridge: LiveBridge, guard: Guard, runner: asyncio.Task
) -> int | None:
    """Handle the page's messages; return the code to close with, if any."""
    while not client.failed.is_set():
        message = await socket.receive()
        if message["type"] == "websocket.disconnect":
            return None
        data, text = message.get("bytes"), message.get("text")
        if data is not None:
            if len(data) > MAX_MESSAGE:
                return _TOO_BIG
            await _handle_media(data, bridge, client.watcher)
        elif text is not None:
            if _size(text) > MAX_MESSAGE:
                return _TOO_BIG
            typed = _handle_control(text, client, bridge, guard, runner)
            if typed is not None:
                await bridge.text(typed)
    return _INTERNAL_ERROR


async def _handle_media(data: bytes, bridge: LiveBridge, watcher: Watcher | None) -> None:
    if not data:
        return
    tag, payload = data[0], data[1:]
    if tag == _AUDIO_TAG:
        if payload and len(payload) <= _MAX_AUDIO and len(payload) % 2 == 0:  # s16le
            await bridge.audio(payload)
    elif watcher:  # which takes the frames
        if tag == _LOOK_TAG:
            watcher.look()
    elif tag == _FRAME_TAG and payload.startswith(_JPEG_MAGIC):
        await bridge.frame(payload)
    elif tag == OVERVIEW_TAG and len(payload) == SIZE:
        bridge.overview(payload)


def _is_typed_message(value: object) -> bool:
    if not isinstance(value, str) or len(value) > _MAX_TYPED or not value.strip():
        return False
    try:
        value.encode()
    except UnicodeEncodeError:  # a lone surrogate, which cannot be sent on
        return False
    return True


def _handle_control(
    text: str, client: _Client, bridge: LiveBridge, guard: Guard, runner: asyncio.Task
) -> str | None:
    """Act on a control message, or return the message the user typed."""
    if len(text) > _MAX_TYPED_JSON:
        return None
    try:
        message = json.loads(text)
    except (ValueError, RecursionError):
        return None
    if not isinstance(message, dict):
        return None
    kind, fields = message.get("type"), set(message)
    if kind == "text":
        if fields == {"type", "text"} and _is_typed_message(message["text"]):
            return message["text"]
        return None
    if len(text) > _MAX_CONTROL:
        return None
    was_on, ended = guard.armed, runner.done() or client.closed
    # The pointer belongs to no output, so it might press on one that is not shown.
    unfit = ended or bool(client.watcher and client.watcher.many)
    if kind == "stop":  # always honoured: it only takes control away
        by = message.get("by")
        guard.stop()
        client.show_control(was_on, by if isinstance(by, str) and by in _STOPPED_BY else "page")
    elif kind == "arm" and fields == {"type"}:
        if not unfit:  # once it has ended, nothing is left to control
            guard.arm()
            bridge.hand_over()
        client.show_control(was_on, "switch")
    elif kind == "arm" and fields == {"type", "stops"} and type(message["stops"]) is int:
        if not unfit:  # by itself, when a session has begun
            guard.arm_at_start(message["stops"])
            bridge.hand_over()
        client.show_control(was_on, "start")
    elif kind == "pause" and fields == {"type"}:  # while the user chooses a level
        guard.pause()
        client.show_control(was_on, "level")
    elif kind == "resume" and fields == {"type"}:
        if not unfit:
            guard.resume()
            if guard.armed:
                bridge.hand_over()
        client.show_control(was_on, "level")
    elif kind == "mic" and fields == {"type", "on"} and isinstance(message["on"], bool):
        client.push(protocol.mic_answer(message["on"], bridge.may_change_mic()))
    elif kind == "speaker" and fields == {"type", "on"} and isinstance(message["on"], bool):
        client.push(protocol.speaker_answer(message["on"], bridge.may_change_mic()))
    elif (
        kind == "confirm"
        and fields == {"type", "id", "allow"}
        and isinstance(message["id"], str)
        and isinstance(message["allow"], bool)
    ):
        bridge.confirm(message["id"], message["allow"])
    return None


async def _run_bridge(bridge: LiveBridge, client: _Client, guard: Guard) -> None:
    try:
        await bridge.run()
    except Exception as exc:  # noqa: BLE001 - the message may hold secrets
        log.error("bridge failed: %s", type(exc).__name__)
        client.push(protocol.status("error", type(exc).__name__))
    if not client.closed:
        guard.release()
        client.push(protocol.armed(False))


async def _serve_client(
    socket: WebSocket,
    client: _Client,
    guard: Guard,
    bridge_factory: Callable[[Emit], LiveBridge],
    record_with: Callable[[_Client], Recorder] | None,
    screen: Grabber | None,
    trace: bool,
) -> None:
    bridge = runner = recorder = watching = None
    tasks: list[asyncio.Task] = []
    code: int | None = _INTERNAL_ERROR
    try:
        await socket.accept()
        emit = client.emit
        if record_with:
            recorder = client.recorder = record_with(client)

            async def emit(item: dict | bytes) -> None:
                await client.emit(item)
                recorder.record(item)

        bridge = client.bridge = bridge_factory(emit)
        if recorder and trace:
            bridge.tracer = Tracer(recorder.trace)
        if screen:
            bridge.sends_pictures = True
            client.watcher = Watcher(screen, bridge, client.show_screen)
            watching = asyncio.create_task(client.watcher.run())
        runner = asyncio.create_task(_run_bridge(bridge, client, guard))
        if watching:
            runner.add_done_callback(lambda _: watching.cancel())
        receiver = asyncio.create_task(_receive_from(socket, client, bridge, guard, runner))
        tasks = [
            receiver,
            asyncio.create_task(client.send_from(socket)),
            asyncio.create_task(client.failed.wait()),
        ]
        done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for task in done:
            if error := task.exception():
                log.warning("connection lost: %s", type(error).__name__)
        if receiver in done and not receiver.exception():
            code = receiver.result()
    except Exception as exc:  # noqa: BLE001 - reported by type only
        log.error("connection failed: %s", type(exc).__name__)
    finally:
        # Disarm first: everything below may wait, or be cancelled.
        client.closed = True
        guard.release()
        if watching:  # before the bridge, whose end may take a while
            watching.cancel()
            tasks.append(watching)
        for task in tasks:
            task.cancel()
        try:
            if bridge:
                await _close_bridge(bridge, runner)
        finally:  # after the bridge, whose last events belong to the session
            if recorder:
                recorder.close()
        # Collected, or asyncio would log a late error with its message.
        await asyncio.gather(*tasks, return_exceptions=True)
        if code is not None:
            with suppress(Exception):  # the page may already be gone
                async with asyncio.timeout(_CLOSE_TIMEOUT):
                    await socket.close(code)


async def _close_bridge(bridge: LiveBridge, runner: asyncio.Task | None) -> None:
    closing = asyncio.create_task(bridge.close())
    waiting = [closing, runner] if runner else [closing]
    _, pending = await asyncio.wait(waiting, timeout=_TEARDOWN_TIMEOUT)
    if pending:
        log.error("bridge teardown abandoned after %s s", _TEARDOWN_TIMEOUT)
    if closing.done() and (error := closing.exception()):
        log.error("bridge close failed: %s", type(error).__name__)
    for task in waiting:
        task.cancel()


def _reply(body: dict, status: int = 200) -> JSONResponse:
    # Kept out of the browser's cache, where it would outlive a delete.
    return JSONResponse(body, status, {"cache-control": "no-store"})


def _refuse_stranger(request: Request, origins: set[str], token: str) -> JSONResponse | None:
    # The page's own GETs carry no Origin, so only a foreign one is refused.
    origin = request.headers.getlist("origin")
    if origin and not _only(origin, origins):
        return _reply({"ok": False}, 403)
    given = request.headers.getlist("x-skyhand-token")
    if not (len(given) == 1 and secrets.compare_digest(given[0].encode(), token.encode())):
        return _reply({"ok": False}, 401)
    return None


def _parse_only(body: bytes, name: str) -> object:
    """The value in a JSON object that holds only that."""
    try:
        message = json.loads(body) if len(body) <= _MAX_CONTROL else None
    except (ValueError, RecursionError):
        return None
    return message.get(name) if isinstance(message, dict) and len(message) == 1 else None


def _parse_text(body: bytes, name: str) -> str | None:
    value = _parse_only(body, name)
    return value if isinstance(value, str) else None


def _parse_level(body: bytes) -> str | None:
    level = _parse_text(body, "level")
    return level if level in LEVELS else None


def _add_history_api(
    app: FastAPI,
    history: History,
    thread: ThreadPoolExecutor,
    origins: set[str],
    token: str,
    forget: Callable[[int | None], None],
    guard: Guard,
) -> None:
    """`forget` is told what is about to be deleted (None: everything)."""

    async def answer(
        request: Request,
        job: Callable[[], dict | None],
        before: Callable[[], None] = lambda: None,
        refused: Callable[[], bool] = lambda: False,
    ) -> JSONResponse:
        """Check who asks, then run job on the history thread; None means unknown."""
        if stranger := _refuse_stranger(request, origins, token):
            return stranger
        if refused():
            return _reply({"ok": False}, 409)
        before()  # here, so that no write slips in between it and the job
        try:
            body = await asyncio.get_running_loop().run_in_executor(thread, job)
        except Exception as exc:  # noqa: BLE001 - the message may hold what was said
            log.warning("history unavailable: %s", type(exc).__name__)
            return _reply({"ok": False}, 503)
        return _reply({"ok": False}, 404) if body is None else _reply(body)

    def number(name: str) -> int:
        """The id in the URL; 0, which no session has, for anything else."""
        return int(name) if name.isascii() and name.isdigit() and len(name) <= 18 else 0

    @app.get("/api/sessions")
    async def list_sessions(request: Request) -> JSONResponse:
        return await answer(request, lambda: {"sessions": history.sessions()})

    @app.get("/api/sessions/{name}")
    async def read_session(name: str, request: Request) -> JSONResponse:
        def read() -> dict | None:
            found = history.entries(number(name))
            return {"id": number(name), "entries": found} if found else None

        return await answer(request, read)

    @app.get("/api/sessions/{name}/trace")
    async def read_trace(name: str, request: Request) -> JSONResponse:
        def read() -> dict | None:
            found = history.trace(number(name))
            known = found or history.entries(number(name))
            return {"id": number(name), "trace": found} if known else None

        return await answer(request, read)

    @app.get("/api/stats")
    async def read_stats(request: Request) -> JSONResponse:
        """Numbers from the traces of the last days, all that are kept if none are given."""
        if stranger := _refuse_stranger(request, origins, token):
            return stranger
        given = request.query_params.getlist("days") or [str(TRACE_DAYS)]
        days = number(given[0]) if len(given) == 1 else 0
        if not 1 <= days <= TRACE_DAYS:
            return _reply({"ok": False}, 400)
        since = time.time() - days * 24 * 3600
        return await answer(request, lambda: summarise(history.traces_since(since), days))

    # While armed the model can click, also in a second tab that the page's own
    # lock knows nothing of, so nothing is deleted.
    def armed() -> bool:
        return guard.armed

    @app.delete("/api/sessions/{name}")
    async def delete_session(name: str, request: Request) -> JSONResponse:
        return await answer(
            request,
            lambda: {"ok": True} if history.delete(number(name)) else None,
            lambda: forget(number(name)),
            armed,
        )

    @app.delete("/api/sessions")
    async def delete_all(request: Request) -> JSONResponse:
        return await answer(
            request, lambda: history.clear() or {"ok": True}, lambda: forget(None), armed
        )


def create_app(
    settings: Settings,
    guard: Guard,
    bridge_factory: Callable[[Emit], LiveBridge],
    token: str,
    static_dir: Path | None,
    history: History | None = None,
    settings_file: Path | None = None,
    open_screen: Callable[[], Grabber] | None = None,
    windows: Windows | None = None,
    make_stop_button: Callable[[Callable, Callable], StopButton] | None = None,
    api_key: ApiKey | None = None,
    language: Language | None = None,
    idle: Idle | None = None,
    hearing: Hearing | None = None,
) -> FastAPI:
    """With a settings_file, the permission level is taken from it and kept there.

    With open_screen the server can capture the screen, for a page that asks it to.
    The windows are watched from the start, to know which one was used before skyhand's.
    make_stop_button is given what a press does and whom to tell that it cannot be shown; the
    button lives as long as a session.
    """
    if not token:
        raise ValueError("the token must not be empty")
    api_key = api_key or ApiKey(settings.api_key)
    language = language or Language()
    idle = idle or Idle()
    hearing = hearing or Hearing()
    if settings_file:
        guard.level = read_level(settings_file)

    @asynccontextmanager
    async def lifespan(_):
        if windows:
            await windows.open()
        try:
            yield
        finally:
            if windows:
                windows.close()

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
    app.add_middleware(_Gate, port=settings.port)
    origins = {f"http://127.0.0.1:{settings.port}", f"http://localhost:{settings.port}"}
    current: _Client | None = None
    quiet_from = 0.0
    record_with = None
    if history:
        # One thread for every call, off the event loop; writes keep their order.
        thread = ThreadPoolExecutor(max_workers=1, thread_name_prefix="history")
        recorder: Recorder | None = None  # the latest connection's

        def forget(session_id: int | None) -> None:
            if recorder:
                recorder.forget(session_id)

        _add_history_api(app, history, thread, origins, token, forget, guard)

        def record_with(client: _Client) -> Recorder:
            nonlocal recorder
            loop = asyncio.get_running_loop()

            def warn() -> None:  # called on the history thread
                with suppress(RuntimeError):  # the loop has closed
                    loop.call_soon_threadsafe(client.push, protocol.warning("history"))

            recorder = Recorder(history, thread, (api_key.value, token), warn)
            return recorder

    def authorised(socket: WebSocket) -> bool:
        given = socket.query_params.getlist("token")
        return (
            _only(socket.headers.getlist("origin"), origins)
            and len(given) == 1
            # as bytes: compare_digest refuses non-ASCII strings
            and secrets.compare_digest(given[0].encode(), token.encode())
        )

    @app.websocket("/ws")
    async def connect(socket: WebSocket) -> None:
        nonlocal current, quiet_from
        if not authorised(socket):
            await socket.close(_POLICY_VIOLATION)  # before accept: no upgrade
            return
        if current is not None:
            await socket.accept()  # otherwise the page cannot see the code
            await socket.close(_TRY_LATER)
            return
        current = client = _Client(guard)  # no await since the check

        def pressed() -> None:
            was_on = guard.armed
            guard.stop()
            client.show_control(was_on, "overlay")

        def tell(shown: bool) -> None:
            client.push(protocol.stop_button(shown))

        button = make_stop_button and asyncio.create_task(make_stop_button(pressed, tell).run())
        try:
            served = socket.query_params.getlist("screen") == ["server"]
            screen = open_screen() if served and open_screen else None
            await _serve_client(
                socket, client, guard, bridge_factory, record_with, screen, settings.trace
            )
        finally:
            if button:
                button.cancel()
            current = None
            quiet_from = time.monotonic() + _QUIET

    def set_level(level: str) -> bool:
        if current and current.bridge:
            return current.bridge.set_level(level)
        raised, unsure = (
            LEVELS.index(level) > LEVELS.index(guard.level),
            time.monotonic() < quiet_from,
        )
        if raised and (guard.armed or unsure):
            return False
        if not unsure:
            guard.user_spoke()
        guard.level = level
        return True

    @app.get("/api/level")
    async def get_level(request: Request) -> JSONResponse:
        return _refuse_stranger(request, origins, token) or _reply(
            {"level": guard.level, "stops": guard.stops}
        )

    @app.put("/api/level")
    async def put_level(request: Request) -> JSONResponse:
        if stranger := _refuse_stranger(request, origins, token):
            return stranger
        level = _parse_level(await request.body())
        if level is None:
            return _reply({"ok": False}, 400)
        if not set_level(level):
            return _reply({"ok": False}, 409)
        saved = True
        if settings_file:
            try:
                save_level(settings_file, level)
            except OSError as exc:
                saved = False
                log.warning("settings not saved: %s", type(exc).__name__)
        if current:
            current.push(protocol.level(level))
        return _reply({"level": level, "saved": saved})

    def locked() -> bool:
        """While there is a session, the model may type and click, also into this page."""
        return current is not None or guard.armed or time.monotonic() < quiet_from

    @app.get("/api/key")
    async def get_key(request: Request) -> JSONResponse:
        """Whether there is a key. The key itself never goes back to the page."""
        return _refuse_stranger(request, origins, token) or _reply(
            {"set": bool(api_key.value), "locked": locked()}
        )

    @app.put("/api/key")
    async def put_key(request: Request) -> JSONResponse:
        if stranger := _refuse_stranger(request, origins, token):
            return stranger
        given = _parse_text(await request.body(), "key")
        if locked():
            return _reply({"ok": False}, 409)
        try:
            api_key.save(given or "")
        except ValueError:
            return _reply({"ok": False}, 400)
        except OSError as exc:
            log.warning("API key not saved: %s", type(exc).__name__)
            return _reply({"ok": False}, 503)
        return _reply({"set": True})

    @app.get("/api/idle")
    async def get_idle(request: Request) -> JSONResponse:
        return _refuse_stranger(request, origins, token) or _reply({"minutes": idle.value})

    @app.put("/api/idle")
    async def put_idle(request: Request) -> JSONResponse:
        """After how many minutes a session ends by itself. Not for the model to choose."""
        if stranger := _refuse_stranger(request, origins, token):
            return stranger
        given = _parse_only(await request.body(), "minutes")
        if locked():
            return _reply({"ok": False}, 409)
        try:
            idle.save(given)
        except ValueError:
            return _reply({"ok": False}, 400)
        except OSError as exc:
            log.warning("idle time not saved: %s", type(exc).__name__)
            return _reply({"ok": False}, 503)
        return _reply({"minutes": idle.value})

    @app.get("/api/hearing")
    async def get_hearing(request: Request) -> JSONResponse:
        return _refuse_stranger(request, origins, token) or _reply({"hearing": hearing.value})

    @app.put("/api/hearing")
    async def put_hearing(request: Request) -> JSONResponse:
        """Not during a session: the model could make itself deaf to the user's "stop"."""
        if stranger := _refuse_stranger(request, origins, token):
            return stranger
        given = _parse_text(await request.body(), "hearing")
        if given not in HEARD:
            return _reply({"ok": False}, 400)
        if current is not None:
            return _reply({"ok": False}, 409)
        try:
            hearing.save(given)
        except OSError as exc:
            log.warning("spoken language not saved: %s", type(exc).__name__)
            return _reply({"ok": False}, 503)
        return _reply({"hearing": given})

    @app.get("/api/language")
    async def get_language(request: Request) -> JSONResponse:
        return _refuse_stranger(request, origins, token) or _reply({"language": language.value})

    @app.post("/api/language")
    async def post_language(request: Request) -> JSONResponse:
        """Not during a session: what approves would change under the user."""
        if stranger := _refuse_stranger(request, origins, token):
            return stranger
        given = _parse_text(await request.body(), "language")
        if given not in VOICES:
            return _reply({"ok": False}, 400)
        if current is not None:
            return _reply({"ok": False}, 409)
        try:
            language.save(given)
        except OSError as exc:
            log.warning("language not saved: %s", type(exc).__name__)
            return _reply({"ok": False}, 503)
        return _reply({"language": given})

    @app.get("/api/screen")
    async def get_screen(request: Request) -> JSONResponse:
        """Whether the server can capture the screen, so that the page need not ask to."""
        if stranger := _refuse_stranger(request, origins, token):
            return stranger
        works = bool(open_screen) and await asyncio.to_thread(open_screen().available)
        return _reply({"server": works})

    @app.post("/api/show")
    async def show(request: Request) -> JSONResponse:
        """Bring skyhand's window up: one that we minimised cannot do so itself."""
        if stranger := _refuse_stranger(request, origins, token):
            return stranger
        if windows:
            with suppress(Unknown):
                await windows.show(for_user=True)
        return _reply({"ok": True})

    @app.get("/healthz")
    async def health() -> dict:
        return {"ok": True}

    @app.post("/api/stop", response_model=None)
    async def stop(request: Request) -> dict | JSONResponse:
        # No token, so a keyboard shortcut can call it. Browsers always send an
        # Origin on a POST, which keeps other sites from calling it.
        given = request.headers.getlist("origin")
        if given and not _only(given, origins):
            return JSONResponse({"ok": False}, status_code=403)
        was_on = guard.armed
        guard.stop()
        if current is not None:
            current.show_control(was_on, "shortcut")
        return {"ok": True}

    if static_dir is not None and (static_dir / "index.html").is_file():
        app.mount("/", StaticFiles(directory=static_dir, html=True))
    else:

        @app.get("/")
        async def placeholder() -> HTMLResponse:
            return HTMLResponse(
                f'<!doctype html><html lang="{language.value}"><meta charset=utf-8>'
                f"<title>Skyhand</title>{_PLACEHOLDERS[language.value]}"
            )

    return app
