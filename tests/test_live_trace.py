"""The trace of scripted live sessions: which records they leave, and that these hold no secrets."""

import asyncio
import json

import pytest
import test_live
from evdev import ecodes
from google.genai import types
from test_live import (
    ENTER,
    GOAWAY,
    FakeSession,
    api_error,
    calls,
    cancellation,
    click,
    code_of,
    content,
    enter,
    heard,
    move,
    resumption,
    say_and_pause,
    until,
)

from skyhand import live
from skyhand.language import VOICES
from skyhand.tools import DECLARATIONS
from skyhand.trace import Tracer

bench = test_live.bench  # the fixture
TOLD = {
    "sent": True,
    "verified": False,
    "note": live._BLIND,
}
DENIED = {"error": VOICES["vi"].denied}
MODEL_AUDIO = bytes(4800)  # 100 ms
SECRET_JPEG = b"\xff\xd8\xffSECRET-PICTURE"


def audio(data=MODEL_AUDIO):
    blob = types.Blob(data=data, mime_type="audio/pcm")
    return content(model_turn=types.Content(parts=[types.Part(inline_data=blob)]))


DONE = content(turn_complete=True)


@pytest.fixture
def traced(bench):
    """A bench whose bridge is traced into `b.records`."""

    def make(*outcomes, **options):
        b = bench(*outcomes, **options)
        b.records = []
        b.bridge.tracer = Tracer(lambda kind, data: b.records.append((kind, data)), lambda: b.now)
        return b

    return make


def of(b, kind):
    return [data for name, data in b.records if name == kind]


def kinds(b):
    return [kind for kind, _ in b.records]


def a_call(id, name, args, **changes):
    return {
        "id": id,
        "turn": 1,
        "name": name,
        "args": args,
        "risky": False,
        "approval": None,
        "wait_ms": 0,
        "approval_ms": None,
        "act_ms": 0,
        "look_ms": 0,
        "total_ms": 0,
        "result": {"ok": True},
        "told": TOLD,
        "picture_bytes": 0,
        "withdrawn": False,
        **changes,
    }


NOT_RUN = {"act_ms": None, "look_ms": None}


async def ended(b, count=1):
    await until(lambda: len(of(b, "call")) == count)
    return of(b, "call")


async def test_a_bridge_is_not_traced_unless_it_is_told_to(bench):
    b = bench(FakeSession([calls(move("a"))]))
    await b.start()
    await until(lambda: b.of("action"))
    assert not b.bridge.tracer.on


async def test_a_connection_and_a_plain_click(traced):
    session = FakeSession()
    b = traced(session)
    await b.start()
    b.now += 2
    session.say(calls(click("a")))
    await ended(b)
    session.say(DONE)
    await until(lambda: of(b, "turn"))
    config = b.connect.configs[0]
    assert b.records == [
        (
            "connect",
            {
                "provider": "gemini",
                "model": "",
                "app": live.APP_VERSION,
                "level": "needed",
                "language": "vi",
                "resumed": False,
                "instruction": config.system_instruction,
                "tools": DECLARATIONS,
            },
        ),
        ("connected", {"ms": 0}),
        ("call", a_call("a", "click", {"x": 1, "y": 2})),
        (
            "turn",
            {
                "n": 1,
                "first_ms": None,
                "audio_in_ms": 0,
                "audio_out_ms": 0,
                "frames": 0,
                "frame_bytes": 0,
                "frames_skipped": 0,
                "end": "complete",
            },
        ),
    ]


async def test_the_steps_of_a_call_are_timed(traced, rig):
    session = FakeSession()
    b = traced(session)
    b.frame_timeout.clear()
    entered, release = b.block_desktop()
    await b.start()
    session.say(calls(move("a")))
    await entered.wait()
    b.now += 0.25
    release.set()
    await until(lambda: b.frame_waits)
    b.now += 0.5
    b.frame_timeout.set()
    [call] = await ended(b)
    assert call["look_ms"] >= 500 and call["total_ms"] == 750
    assert call["act_ms"] + call["look_ms"] == 750


async def test_a_turn_counts_what_was_heard_seen_and_said(traced):
    session = FakeSession()
    b = traced(session)
    await b.start()
    await b.bridge.audio(bytes(3200))
    await b.bridge.frame(SECRET_JPEG)
    await until(lambda: session.audio and session.video)
    session.say(heard("xin chào"))
    await until(lambda: b.of("transcript"))
    b.now += 0.4
    session.say(audio(), audio(), DONE)
    await until(lambda: of(b, "turn"))
    assert of(b, "turn") == [
        {
            "n": 1,
            "first_ms": 900,  # the transcript is taken to come 500 ms after the speech
            "audio_in_ms": 100,
            "audio_out_ms": 200,
            "frames": 2,  # and once more as the user began to speak
            "frame_bytes": 2 * len(SECRET_JPEG),
            "frames_skipped": 0,
            "end": "complete",
        }
    ]


async def test_what_could_not_be_sent_is_not_counted(traced):
    session = FakeSession()
    session.send_error = RuntimeError("gone")
    b = traced(session)
    await b.start()
    await b.bridge.audio(bytes(3200))
    await b.bridge.frame(SECRET_JPEG)
    await b.bridge.text("mở nhạc")
    await asyncio.sleep(0.01)
    session.say(audio(), DONE)
    await until(lambda: of(b, "turn"))
    [turn] = of(b, "turn")
    assert (turn["audio_in_ms"], turn["frames"], turn["first_ms"]) == (0, 0, None)


async def test_a_typed_message_starts_the_clock_but_is_no_note(traced):
    session = FakeSession()
    b = traced(session)
    await b.start()
    await b.bridge.text("mở nhạc")
    await until(lambda: session.texts)
    b.now += 0.3
    session.say(audio(), DONE)
    await until(lambda: of(b, "turn"))
    assert of(b, "turn")[0]["first_ms"] == 300
    assert of(b, "note") == [] and "mở nhạc" not in json.dumps(b.records, ensure_ascii=False)


async def test_our_own_notes_are_kept(traced):
    session = FakeSession()
    b = traced(session)
    await b.start()
    assert b.bridge.set_level("ask")
    await until(lambda: session.texts)
    assert of(b, "note") == [{"text": session.texts[0]}]
    assert session.texts[0].startswith("[skyhand]")


async def test_usage_belongs_to_the_turn_it_comes_with_or_after(traced):
    def usage(total, **fields):
        return types.LiveServerMessage(
            usage_metadata=types.UsageMetadata(total_token_count=total), **fields
        )

    session = FakeSession()
    b = traced(session)
    await b.start()
    call = types.LiveServerToolCall(
        function_calls=[types.FunctionCall(id="a", name="move", args={"x": 1, "y": 2})]
    )
    session.say(usage(10, tool_call=call), DONE, usage(20))
    await until(lambda: len(of(b, "usage")) == 2)
    assert of(b, "usage") == [{"turn": 1, "total": 10}, {"turn": 1, "total": 20}]


async def test_unreadable_usage_ends_the_tracing_and_not_the_session(traced, monkeypatch, caplog):
    def broken(_metadata):
        raise AttributeError("secret")

    monkeypatch.setattr(live, "from_gemini", broken)
    session = FakeSession()
    b = traced(session)
    await b.start()
    session.say(types.LiveServerMessage(usage_metadata=types.UsageMetadata(total_token_count=1)))
    session.say(calls(move("a")))
    await until(lambda: session.responses)
    assert not b.bridge.tracer.on and b.states() == ["connecting", "connected"]
    assert "AttributeError" in caplog.text and "secret" not in caplog.text


# --- approval


async def asking(b, session, call=ENTER):
    await b.start()
    session.say(calls(call))
    await until(lambda: b.of("confirm_request"))
    b.now += 4


ENTER_ARGS = {"keys": ["enter"]}


async def test_approval_by_voice(traced):
    session = FakeSession()
    b = traced(session)
    await asking(b, session)
    await say_and_pause(b, session, "cho phép {c}")
    [call] = await ended(b)
    assert call == a_call(
        "r",
        "press_keys",
        ENTER_ARGS,
        risky=True,
        approval="voice",
        approval_ms=4000,
        total_ms=4000,
    )


async def test_approval_by_button(traced):
    session = FakeSession()
    b = traced(session)
    await asking(b, session)
    b.countdown.clear()
    b.bridge.confirm("r", True)
    await until(lambda: 3 in b.sleeps)
    b.now += 3
    b.countdown.set()
    [call] = await ended(b)
    assert call == a_call(
        "r",
        "press_keys",
        ENTER_ARGS,
        risky=True,
        approval="button",
        approval_ms=4000,
        act_ms=3000,  # the user's time to click back into the window
        total_ms=7000,
    )


async def test_a_refusal(traced, rig):
    session = FakeSession()
    b = traced(session)
    await asking(b, session)
    b.bridge.confirm("r", False)
    [call] = await ended(b)
    assert call == a_call(
        "r",
        "press_keys",
        ENTER_ARGS,
        risky=True,
        approval="refused",
        approval_ms=4000,
        total_ms=4000,
        result={"error": "user did not approve"},
        told=DENIED,  # in the words that the model got
        **NOT_RUN,
    )
    assert not rig.log


async def test_the_code_to_say_is_in_no_record(traced):
    session = FakeSession()
    b = traced(session)
    await asking(b, session)
    code = code_of(b)
    b.bridge.confirm("r", False)
    [call] = await ended(b)
    assert code not in json.dumps([call["args"], call["result"], call["told"]])


# --- calls that do not run to their end


async def test_stop_during_a_call(traced, rig):
    session = FakeSession()
    b = traced(session)
    entered, release = b.block_desktop()
    await b.start()
    session.say(calls(click("a"), click("b")))
    await entered.wait()
    b.now += 1
    b.guard.stop()
    release.set()
    first, second = await ended(b, 2)
    stopped = {"result": {"error": "stopped"}, "told": {"error": "stopped"}, **NOT_RUN}
    args = {"x": 1, "y": 2}
    assert first == a_call("a", "click", args, total_ms=1000, **stopped)
    never = {"risky": None, "wait_ms": None}
    assert second == a_call("b", "click", args, total_ms=1000, **never, **stopped)
    assert not [event for event in rig.log if event[0] == ecodes.EV_KEY]


@pytest.mark.parametrize("how", [cancellation("a"), content(interrupted=True)])
async def test_a_withdrawn_call_that_ran(traced, how):
    session = FakeSession()
    b = traced(session)
    b.frame_timeout.clear()
    await b.start()
    session.say(calls(move("a"), move("b")))
    await until(lambda: b.frame_waits)
    session.say(how, cancellation("b"))
    await until(lambda: session.received == 3)
    b.frame_timeout.set()
    queued, ran = await ended(b, 2)
    never = {"risky": None, "wait_ms": None, "result": None, "told": None, **NOT_RUN}
    assert queued == a_call("b", "move", {"x": 1, "y": 2}, withdrawn=True, **never)
    assert ran == a_call("a", "move", {"x": 1, "y": 2}, withdrawn=True, told=None)
    assert of(b, "note") == [{"text": session.texts[0]}]  # how the model heard of it


async def test_a_call_asked_for_again_is_one_record(traced):
    session = FakeSession()
    b = traced(session)
    b.frame_timeout.clear()
    await b.start()
    session.say(calls(move("a")))
    await until(lambda: b.frame_waits)
    session.say(cancellation("a"), calls(move("b")))
    await until(lambda: session.received == 3)
    b.frame_timeout.set()
    [call] = await ended(b)
    assert [response.id for response in session.responses] == ["b"]
    assert call == a_call("a", "move", {"x": 1, "y": 2}, withdrawn=True)
    assert not b.bridge.tracer._calls


async def test_a_request_that_outlives_the_models_cancellation(traced):
    session = FakeSession()
    b = traced(session)
    await asking(b, session)
    session.say(cancellation("r"), content(interrupted=True), DONE)
    await until(lambda: b.of("turn_complete"))
    session.say(calls(enter("r2")))
    await until(lambda: session.received == 5)
    await say_and_pause(b, session, "cho phép {c}")
    [call] = await ended(b)
    assert (call["id"], call["approval"], call["withdrawn"]) == ("r", "voice", True)
    assert call["told"] == TOLD


async def test_a_full_queue(traced):
    session = FakeSession()
    b = traced(session)
    entered, release = b.block_desktop()
    await b.start()
    session.say(calls(move("run")))
    await entered.wait()
    session.say(calls(*(move(f"q{n}") for n in range(9))))
    [call] = await ended(b)
    busy = {"error": "busy"}
    never = {"risky": None, "wait_ms": None, **NOT_RUN}
    assert call == a_call("q8", "move", {"x": 1, "y": 2}, result=busy, told=busy, **never)
    release.set()
    assert len(await ended(b, 10)) == 10


async def test_goaway_during_a_call(traced):
    first = FakeSession()
    b = traced(first, FakeSession())
    entered, _release = b.block_desktop()
    await b.start()
    first.say(calls(click("a"), click("b")))
    await entered.wait()
    b.now += 1
    first.say(GOAWAY)
    await until(lambda: b.states().count("connected") == 2)
    assert kinds(b) == [
        *("connect", "connected", "call", "call", "turn", "lost"),
        *("connect", "connected"),
    ]
    running, queued = of(b, "call")
    args = {"x": 1, "y": 2}
    stopped = {"result": {"error": "stopped"}, "told": None, **NOT_RUN}
    assert running == a_call("a", "click", args, total_ms=1000, **stopped)
    never = {"risky": None, "wait_ms": None, "result": None, "told": None, **NOT_RUN}
    assert queued == a_call("b", "click", args, total_ms=1000, **never)
    assert of(b, "turn")[0]["end"] == "lost"
    assert of(b, "lost") == [{"detail": "GoAway", "fatal": False}]


async def test_a_rejected_handle(traced):
    first = FakeSession([resumption("SECRET-HANDLE"), GOAWAY])
    b = traced(first, api_error("NOT_FOUND: SECRET-HANDLE", 404), FakeSession())
    await b.start()
    await until(lambda: len(b.connect.configs) == 3 and b.states()[-1] == "connected")
    assert [connect["resumed"] for connect in of(b, "connect")] == [False, True, False]
    assert of(b, "lost") == [
        {"detail": "GoAway", "fatal": False},
        {"detail": "APIError 404 NOT_FOUND", "fatal": False},  # it goes on without the handle
    ]
    assert "SECRET" not in json.dumps(b.records)


async def test_a_loss_that_ends_the_session(traced):
    b = traced(RuntimeError("API key SECRET-KEY is bad"))
    b.task = asyncio.create_task(b.bridge.run())
    await until(lambda: "error" in b.states())
    assert of(b, "lost") == [{"detail": "RuntimeError API key", "fatal": True}]
    assert "SECRET-KEY" not in json.dumps(b.records)


async def test_giving_up_is_fatal_too(traced):
    b = traced(*[OSError()] * 5)
    b.task = asyncio.create_task(b.bridge.run())
    await until(lambda: "error" in b.states())
    assert [lost["fatal"] for lost in of(b, "lost")] == [False] * 4 + [True]


async def test_closing_ends_what_is_open_and_is_no_loss(traced):
    session = FakeSession()
    b = traced(session)
    entered, _release = b.block_desktop()
    await b.start()
    session.say(calls(move("a")))
    await entered.wait()
    await b.bridge.close()
    assert kinds(b) == ["connect", "connected", "call", "turn"]
    assert of(b, "call")[0]["result"] == {"error": "stopped"}


# --- what must never be there, and never happen


async def test_no_record_holds_a_picture_or_sound(traced):
    session = FakeSession()
    b = traced(session)
    b.frame_timeout.clear()
    await b.start()
    await b.bridge.audio(b"SECRET-SOUND")
    await b.bridge.frame(SECRET_JPEG)
    await until(lambda: session.video)
    session.say(audio(b"SECRET-VOICE"), calls(move("a")))
    await until(lambda: b.frame_waits)
    b.now += 0.2
    for _ in range(2):
        await b.bridge.frame(SECRET_JPEG)
        await asyncio.sleep(0.001)
        b.now += 0.2
    [call] = await ended(b)
    session.say(DONE)
    await until(lambda: of(b, "turn"))
    assert session.responses[0].parts and call["picture_bytes"] == len(SECRET_JPEG)
    assert "SECRET" not in json.dumps(b.records)


async def test_a_failing_sink_changes_nothing(traced, rig, caplog):
    def full(_kind, _data):
        raise OSError("disk full")

    session = FakeSession()
    b = traced(session)
    b.bridge.tracer = Tracer(full, lambda: b.now)
    await b.start()
    session.say(calls(ENTER))
    await until(lambda: b.of("confirm_request"))
    assert not rig.log  # still asked for
    b.bridge.confirm("r", True)
    await until(lambda: session.responses)
    assert b.of("action")[0]["result"] == {"ok": True}
    assert caplog.text.count("tracing ended") == 1
