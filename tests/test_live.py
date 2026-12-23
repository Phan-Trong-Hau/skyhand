import asyncio
import logging
import time
import unicodedata
from contextlib import asynccontextmanager, suppress

import pytest
from evdev import ecodes
from google.genai import errors, types

from skyhand import live, protocol
from skyhand.config import Settings
from skyhand.live import SYSTEM_INSTRUCTION, LiveBridge, build_config, gemini_connect
from skyhand.safety import Guard


class FakeSession:
    """Plays scripted turns; `say` adds more while the bridge is running."""

    def __init__(self, *turns):
        self.turns: asyncio.Queue = asyncio.Queue()
        for turn in turns:
            self.turns.put_nowait(turn)
        self.audio, self.video, self.responses = [], [], []
        self.received = 0
        self.send_error = None
        self.send_gate: asyncio.Event | None = None

    def say(self, *messages):
        self.turns.put_nowait(list(messages))

    async def receive(self):
        turn = await self.turns.get()
        if isinstance(turn, BaseException):
            raise turn
        for message in turn:
            self.received += 1
            yield message

    async def send_realtime_input(self, audio=None, video=None):
        if self.send_gate:
            await self.send_gate.wait()
        if self.send_error:
            raise self.send_error
        if audio:
            self.audio.append(audio)
        if video:
            self.video.append(video)

    async def send_tool_response(self, function_responses):
        if self.send_error:
            raise self.send_error
        self.responses.extend(function_responses)


class FakeConnect:
    """Hands out sessions (or raises) in order; records every config."""

    def __init__(self, *outcomes):
        self.outcomes = list(outcomes)
        self.configs, self.closed = [], []

    @asynccontextmanager
    async def __call__(self, config):
        self.configs.append(config)
        outcome = self.outcomes.pop(0) if self.outcomes else FakeSession()
        if isinstance(outcome, BaseException):
            raise outcome
        try:
            yield outcome
        finally:
            self.closed.append(outcome)


def content(**fields):
    return types.LiveServerMessage(server_content=types.LiveServerContent(**fields))


def heard(text):
    return content(input_transcription=types.Transcription(text=text))


def calls(*specs):
    return types.LiveServerMessage(tool_call=types.LiveServerToolCall(function_calls=[
        types.FunctionCall(id=i, name=name, args=args) for i, name, args in specs]))


def move(i):
    return (i, "move", {"x": 1, "y": 2})


def click(i):
    return (i, "click", {"x": 1, "y": 2})


def cancellation(*ids):
    return types.LiveServerMessage(
        tool_call_cancellation=types.LiveServerToolCallCancellation(ids=list(ids)))


def resumption(handle, resumable=True):
    return types.LiveServerMessage(session_resumption_update=(
        types.LiveServerSessionResumptionUpdate(new_handle=handle, resumable=resumable)))


GOAWAY = types.LiveServerMessage(go_away=types.LiveServerGoAway(time_left="5s"))


async def until(predicate):
    async with asyncio.timeout(2):
        while not predicate():
            await asyncio.sleep(0)


class Bench:
    def __init__(self, rig, *outcomes):
        self.rig = rig
        self.connect = FakeConnect(*outcomes)
        self.guard = Guard()
        self.guard.arm()
        self.events, self.sleeps = [], []
        self.now = 100.0
        self.bridge = LiveBridge(self.connect, rig.desktop, self.guard, self.emit,
                                 clock=lambda: self.now, sleep=self.sleep)
        self.task = None

    async def emit(self, event):
        self.events.append(event)

    async def sleep(self, seconds):
        self.sleeps.append(seconds)
        await asyncio.sleep(0)

    def of(self, kind):
        return [e for e in self.events if isinstance(e, dict) and e["type"] == kind]

    def states(self):
        return [e["state"] for e in self.of("status")]

    async def start(self):
        self.task = asyncio.create_task(self.bridge.run())
        await until(lambda: "connected" in self.states())

    def block_desktop(self):
        """Make the desktop's first sleep hang; returns (entered, release)."""
        entered, release = asyncio.Event(), asyncio.Event()

        async def sleep(_seconds):
            entered.set()
            await release.wait()

        self.rig.desktop.sleep = sleep
        return entered, release


@pytest.fixture
async def bench(rig):
    made = []

    def make(*outcomes):
        made.append(Bench(rig, *outcomes))
        return made[-1]

    yield make
    for b in made:
        await b.bridge.close()
        if b.task:
            await asyncio.wait_for(b.task, 2)
    assert asyncio.all_tasks() == {asyncio.current_task()}, "leaked tasks"


def test_config_has_compression_resumption_tools_minimal_thinking():
    config = build_config("h1")
    assert config.response_modalities == ["AUDIO"]
    assert config.system_instruction == SYSTEM_INSTRUCTION
    assert config.context_window_compression.sliding_window is not None
    assert config.session_resumption.handle == "h1"
    assert config.thinking_config.thinking_level == types.ThinkingLevel.MINIMAL
    assert config.input_audio_transcription and config.output_audio_transcription
    names = [d.name for d in config.tools[0].function_declarations]
    assert names == ["move", "click", "drag", "scroll", "type_text", "press_keys"]
    assert build_config(None).session_resumption.handle is None


def test_system_instruction():
    assert SYSTEM_INSTRUCTION.startswith("You are skyhand, controlling")
    assert 'If the user says stop or "dừng", stop at once.' in SYSTEM_INSTRUCTION


def test_gemini_connect(monkeypatch):
    seen = {}

    class Client:
        def __init__(self, **kwargs):
            seen["client"] = kwargs
            self.aio = self
            self.live = self

        def connect(self, **kwargs):
            seen["connect"] = kwargs
            return "cm"

    monkeypatch.setattr(live.genai, "Client", Client)
    config = build_config(None)
    assert gemini_connect(Settings(api_key="k", model="m"))(config) == "cm"
    assert seen["client"] == {"api_key": "k", "vertexai": False,
                              "http_options": {"api_version": "v1beta"}}
    assert seen["connect"] == {"model": "m", "config": config}


def test_protocol_events():
    assert protocol.transcript("user", "a") == {"type": "transcript", "who": "user", "text": "a"}
    assert protocol.turn_complete() == {"type": "turn_complete"}
    assert protocol.interrupted() == {"type": "interrupted"}
    assert protocol.action("i", "move", {"x": 1}, {"ok": True}) == {
        "type": "action", "id": "i", "name": "move", "args": {"x": 1}, "result": {"ok": True}}
    assert protocol.status("error", "d") == {"type": "status", "state": "error", "detail": "d"}
    assert protocol.armed(False) == {"type": "armed", "value": False}


async def test_status_order(bench):
    b = bench()
    await b.start()
    assert b.states() == ["connecting", "connected"]


async def test_audio_mime(bench):
    session = FakeSession()
    b = bench(session)
    await b.start()
    await b.bridge.audio(b"ab")
    await until(lambda: session.audio)
    assert (session.audio[0].data, session.audio[0].mime_type) == (b"ab", "audio/pcm;rate=16000")


async def test_audio_relayed_within_5ms(bench):
    session = FakeSession()
    b = bench(session)
    await b.start()
    worst = 0.0
    for n in range(1, 51):
        start = time.perf_counter()
        await b.bridge.audio(b"ab")
        await until(lambda: len(session.audio) == n)
        worst = max(worst, time.perf_counter() - start)
    assert worst < 0.005


async def test_slow_send_never_blocks_and_drops_oldest(bench):
    session = FakeSession()
    session.send_gate = asyncio.Event()
    b = bench(session)
    await b.start()
    await b.bridge.audio(b"first")
    await asyncio.sleep(0)  # the sender is now stuck on it
    for n in range(40):
        await asyncio.wait_for(b.bridge.audio(bytes([n])), 0.1)
    session.send_gate.set()
    await until(lambda: len(session.audio) == 26)
    assert [a.data for a in session.audio[1:]] == [bytes([n]) for n in range(15, 40)]


async def test_send_failure_is_swallowed(bench):
    session = FakeSession()
    b = bench(session)
    await b.start()
    session.send_error = ConnectionError("gone")
    await b.bridge.audio(b"ab")
    await asyncio.sleep(0.01)
    session.send_error = None
    await b.bridge.audio(b"cd")
    await until(lambda: session.audio)
    assert b.states() == ["connecting", "connected"]


async def test_input_while_disconnected_is_dropped(bench):
    session = FakeSession()
    b = bench(session)
    await b.bridge.audio(b"early")
    await b.bridge.frame(b"early")
    await b.start()
    await b.bridge.audio(b"ab")
    await b.bridge.frame(b"jpg")  # the dropped frame did not start the 1 s window
    await until(lambda: session.audio and session.video)
    assert [a.data for a in session.audio] == [b"ab"]
    assert [v.data for v in session.video] == [b"jpg"]


async def test_second_frame_within_1s_dropped(bench):
    session = FakeSession()
    b = bench(session)
    await b.start()
    for at, data in ((100.0, b"1"), (100.9, b"2"), (101.0, b"3")):
        b.now = at
        await b.bridge.frame(data)
        await asyncio.sleep(0.001)
    assert [v.data for v in session.video] == [b"1", b"3"]
    assert session.video[0].mime_type == "image/jpeg"


async def test_model_audio_emitted_as_bytes(bench):
    part = types.Part(inline_data=types.Blob(data=b"pcm", mime_type="audio/pcm;rate=24000"))
    b = bench(FakeSession([content(model_turn=types.Content(parts=[part, types.Part()]))]))
    await b.start()
    await until(lambda: b"pcm" in b.events)


async def test_transcripts_emitted(bench):
    b = bench(FakeSession([
        heard("xin"),
        content(output_transcription=types.Transcription(text="chào")),
        content(turn_complete=True),
    ]))
    await b.start()
    await until(lambda: b.of("turn_complete"))
    assert b.of("transcript") == [protocol.transcript("user", "xin"),
                                  protocol.transcript("model", "chào")]


async def test_receive_is_looped_over_two_turns(bench):
    b = bench(FakeSession([heard("one"), content(turn_complete=True)],
                          [heard("two"), content(turn_complete=True)]))
    await b.start()
    await until(lambda: len(b.of("turn_complete")) == 2)
    assert len(b.connect.configs) == 1


async def test_tool_call_answered_with_same_id(bench):
    session = FakeSession([calls(move("id-7"))])
    b = bench(session)
    await b.start()
    await until(lambda: session.responses)
    response = session.responses[0]
    assert (response.id, response.name, response.response) == ("id-7", "move", {"ok": True})
    assert b.of("action") == [
        protocol.action("id-7", "move", {"x": 1, "y": 2}, {"ok": True})]


async def test_blocked_tool_does_not_stall_receive(bench):
    session = FakeSession()
    b = bench(session)
    entered, release = b.block_desktop()
    await b.start()
    session.say(calls(move("a")))
    await entered.wait()
    session.say(heard("still listening"))
    await until(lambda: b.of("transcript"))
    assert not session.responses
    release.set()
    await until(lambda: session.responses)


async def test_tool_queue_is_bounded(bench):
    session = FakeSession()
    b = bench(session)
    entered, release = b.block_desktop()
    await b.start()
    session.say(calls(move("run")))
    await entered.wait()
    session.say(calls(*(move(f"q{n}") for n in range(10))))
    await until(lambda: len(session.responses) == 2)
    assert [(r.id, r.response) for r in session.responses] == [
        ("q8", {"error": "busy"}), ("q9", {"error": "busy"})]
    assert [a["id"] for a in b.of("action")] == ["q8", "q9"]
    release.set()
    await until(lambda: len(session.responses) == 11)


async def test_interrupted_cancels_tools_and_emits(bench, rig):
    session = FakeSession()
    b = bench(session)
    entered, _release = b.block_desktop()
    await b.start()
    session.say(calls(click("a"), click("b")))
    await entered.wait()
    session.say(content(interrupted=True))
    await until(lambda: b.of("interrupted") and b.of("action"))
    assert [(a["id"], a["result"]) for a in b.of("action")] == [("a", {"error": "stopped"})]
    assert not rig.desktop._held
    rig.desktop.sleep = rig.sleep
    session.say(calls(move("c")))
    await until(lambda: session.responses)
    assert [r.id for r in session.responses] == ["c"]


async def test_cancellation_only_drops_listed_ids(bench):
    session = FakeSession()
    b = bench(session)
    entered, release = b.block_desktop()
    await b.start()
    session.say(calls(move("a"), move("b"), move("c")))
    await entered.wait()
    session.say(cancellation("b"))
    session.say(heard("x"))
    await until(lambda: b.of("transcript"))
    release.set()
    await until(lambda: len(session.responses) == 2)
    assert [r.id for r in session.responses] == ["a", "c"]


async def test_cancellation_of_running_call(bench):
    session = FakeSession()
    b = bench(session)
    entered, release = b.block_desktop()
    await b.start()
    session.say(calls(move("a"), move("b")))
    await entered.wait()
    session.say(cancellation("a"))
    await until(lambda: b.of("action"))
    release.set()
    await until(lambda: session.responses)
    assert [r.id for r in session.responses] == ["b"]


@pytest.mark.parametrize("deltas,stops", [
    (["dừng lại"], True),
    (["d", "ừng"], True),
    ([unicodedata.normalize("NFD", "DỪNG")], True),
    (["please ", "Stop."], True),
    (["stopwatch"], False),
    (["đừng"], False),
])
async def test_stop_word(bench, deltas, stops):
    b = bench(FakeSession([*map(heard, deltas), content(turn_complete=True)]))
    await b.start()
    await until(lambda: b.of("turn_complete"))
    assert b.guard.armed is not stops
    assert b.of("armed") == ([protocol.armed(False)] if stops else [])


async def test_stop_word_does_not_outlive_rearm_or_turn(bench):
    session = FakeSession()
    b = bench(session)
    await b.start()
    session.say(heard("stop"))
    await until(lambda: not b.guard.armed)
    b.guard.arm()  # the button, before the turn is over
    session.say(heard(" now"), content(turn_complete=True), heard("go"))
    await until(lambda: len(b.of("transcript")) == 3)
    assert b.guard.armed


async def test_speech_resets_budget(bench):
    b = bench(FakeSession([heard("go")]))
    b.guard.max_actions = 1
    b.guard.check_action()
    await b.start()
    await until(lambda: b.of("transcript"))
    assert b.guard.check_action() is None


async def test_stop_during_tool_call_refuses_queued_even_if_rearmed(bench, rig):
    session = FakeSession()
    b = bench(session)
    entered, release = b.block_desktop()
    await b.start()
    session.say(calls(click("a"), click("b")))
    await entered.wait()
    session.say(heard("dừng"))
    await until(lambda: not b.guard.armed)
    b.guard.arm()
    release.set()
    await until(lambda: len(session.responses) == 2)
    assert [r.response for r in session.responses] == [{"error": "stopped"}] * 2
    assert not rig.desktop._held
    assert [e for e in rig.log if e[0] == ecodes.EV_KEY] == []


async def test_goaway_reconnects_with_handle_and_stays_disarmed(bench):
    first = FakeSession([resumption("h1"), resumption("junk", resumable=False), GOAWAY])
    second = FakeSession()
    b = bench(first, second)
    b.guard.stop()
    await b.start()
    await until(lambda: b.states().count("connected") == 2)
    assert b.states() == ["connecting", "connected", "reconnecting", "connected"]
    assert [c.session_resumption.handle for c in b.connect.configs] == [None, "h1"]
    assert b.sleeps == [1]
    assert not b.guard.armed and not b.of("armed")
    assert b.connect.closed == [first]


async def test_reconnect_drops_pending_tools(bench, rig):
    first, second = FakeSession(), FakeSession()
    b = bench(first, second)
    entered, _release = b.block_desktop()
    await b.start()
    first.say(calls(click("a"), click("b")))
    await entered.wait()
    first.say(GOAWAY)
    await until(lambda: b.states().count("connected") == 2)
    assert [(a["id"], a["result"]) for a in b.of("action")] == [("a", {"error": "stopped"})]
    rig.desktop.sleep = rig.sleep
    second.say(calls(move("c")))
    await until(lambda: second.responses)
    assert [r.id for r in second.responses] == ["c"] and not first.responses
    assert not rig.desktop._held


async def test_closed_connection_reconnects(bench):
    b = bench(FakeSession([]), FakeSession())
    await b.start()
    await until(lambda: b.states().count("connected") == 2)


async def test_backoff_then_error(bench):
    b = bench(*[OSError("down")] * 5)
    await asyncio.wait_for(b.bridge.run(), 2)
    assert b.sleeps == [1, 2, 4, 8]
    assert b.states() == ["connecting", *["reconnecting"] * 4, "error"]
    assert len(b.connect.configs) == 5


async def test_message_resets_backoff(bench):
    b = bench(OSError(), OSError(), FakeSession([heard("hi")], []), OSError(), FakeSession())
    await b.start()
    await until(lambda: b.states().count("connected") == 2)
    assert b.sleeps == [1, 2, 1, 2]


@pytest.mark.parametrize("marker", [
    "RESOURCE_EXHAUSTED", "API key", "PERMISSION_DENIED", "UNAUTHENTICATED", "NOT_FOUND"])
async def test_quota_error_no_retry(bench, caplog, marker):
    caplog.set_level(logging.DEBUG)
    error = errors.APIError(1011, {"message": f"{marker} for AIzaSECRET"})
    b = bench(error)
    await asyncio.wait_for(b.bridge.run(), 2)
    assert b.sleeps == [] and b.states() == ["connecting", "error"]
    detail = b.of("status")[-1]["detail"]
    assert marker in detail
    assert "AIzaSECRET" not in detail + caplog.text


async def test_emit_failure_does_not_drop_the_session(bench, caplog):
    session = FakeSession([heard("secretword")])
    b = bench(session)

    async def emit(event):
        b.events.append(event)
        if isinstance(event, dict) and event["type"] == "transcript":
            raise RuntimeError("secretword")

    b.bridge._emit_to = emit
    await b.start()
    session.say(content(turn_complete=True))
    await until(lambda: b.of("turn_complete"))
    assert len(b.connect.configs) == 1
    assert "RuntimeError" in caplog.text and "secretword" not in caplog.text


async def test_close_releases_and_returns(bench, rig):
    session = FakeSession()
    b = bench(session)
    entered, _release = b.block_desktop()
    await b.start()
    session.say(calls(("a", "drag", {"x1": 0, "y1": 0, "x2": 9, "y2": 9})))
    await entered.wait()
    await asyncio.wait_for(b.bridge.close(), 2)
    await asyncio.wait_for(b.task, 2)
    assert not rig.desktop._held and b.connect.closed == [session]
    assert not session.responses
    await b.bridge.audio(b"late")
    await b.bridge.close()


async def test_close_during_backoff(bench):
    b = bench(OSError())
    sleeping = asyncio.Event()

    async def forever(_seconds):
        sleeping.set()
        await asyncio.Event().wait()

    b.bridge._sleep = forever
    b.task = asyncio.create_task(b.bridge.run())
    await sleeping.wait()
    await asyncio.wait_for(b.bridge.close(), 2)
    await asyncio.wait_for(b.task, 2)
    assert len(b.connect.configs) == 1


async def test_close_before_run(bench):
    b = bench()
    await b.bridge.close()
    await asyncio.wait_for(b.bridge.run(), 2)
    assert b.connect.configs == []


async def test_close_from_emit_does_not_deadlock(bench):
    b = bench(FakeSession([heard("bye")]))

    async def emit(event):
        if event["type"] == "transcript":
            await b.bridge.close()

    b.bridge._emit_to = emit
    await asyncio.wait_for(b.bridge.run(), 2)


async def test_cancelling_run_cleans_up(bench):
    session = FakeSession()
    b = bench(session)
    await b.start()
    b.task.cancel()
    with suppress(asyncio.CancelledError):
        await b.task
    b.task = None
    assert b.connect.closed == [session]


async def test_second_close_does_not_interrupt_teardown(bench):
    closing, release = asyncio.Event(), asyncio.Event()
    b = bench()

    @asynccontextmanager
    async def connect(config):
        try:
            yield FakeSession()
        finally:
            closing.set()
            await release.wait()
            b.sleeps.append("closed")

    b.bridge._connect = connect
    await b.start()
    first = asyncio.create_task(b.bridge.close())
    await closing.wait()
    second = asyncio.create_task(b.bridge.close())
    await asyncio.sleep(0.01)
    assert not first.done() and not second.done()
    release.set()
    await asyncio.wait_for(asyncio.gather(first, second), 2)
    assert b.sleeps == ["closed"]


async def test_error_while_closing_does_not_retry(bench):
    b = bench()

    @asynccontextmanager
    async def connect(config):
        try:
            yield FakeSession()
        finally:
            raise OSError("close failed")

    b.bridge._connect = connect
    await b.start()
    await asyncio.wait_for(b.bridge.close(), 2)
    await asyncio.wait_for(b.task, 2)
    assert b.states() == ["connecting", "connected"] and b.sleeps == []
