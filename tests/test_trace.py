"""The tracer: what it collects of a session, and that it never gets in the way."""

import json

import pytest

from skyhand.trace import Tracer

SETUP = {
    "provider": "gemini",
    "model": "gemini-4-live",
    "app": "0.1.0",
    "level": "needed",
    "language": "en",
    "resumed": False,
    "instruction": "You are skyhand",
    "tools": [{"name": "click"}],
}
PCM_IN = bytes(3200)  # 100 ms at 16 kHz
PCM_OUT = bytes(4800)  # 100 ms at 24 kHz


class Clock:
    def __init__(self):
        self.now = 100.0

    def __call__(self):
        return self.now


@pytest.fixture
def clock():
    return Clock()


@pytest.fixture
def records():
    return []


@pytest.fixture
def tracer(records, clock):
    return Tracer(lambda kind, data: records.append((kind, data)), clock)


def only(records, kind):
    """The one record there is of that kind."""
    [data] = [data for name, data in records if name == kind]
    return data


def all_of(records, kind):
    return [data for name, data in records if name == kind]


# --- the connection


def test_a_connection(tracer, records, clock):
    tracer.connect(**SETUP)
    clock.now += 0.25
    tracer.connected()
    tracer.lost("APIError 1011", False)
    assert records == [
        ("connect", SETUP),
        ("connected", {"ms": 250}),
        ("lost", {"detail": "APIError 1011", "fatal": False}),
    ]


def test_the_resumption_handle_is_never_kept(tracer, records):
    tracer.connect(**{**SETUP, "resumed": "secret-handle"})
    assert only(records, "connect")["resumed"] is True
    assert "secret-handle" not in json.dumps(records)


def test_a_note_to_the_model(tracer, records):
    tracer.note("[skyhand] Look at the screen")
    assert records == [("note", {"text": "[skyhand] Look at the screen"})]


# --- turns


def test_a_turn(tracer, records, clock):
    tracer.audio_in(PCM_IN)
    tracer.audio_in(PCM_IN)
    tracer.frame(b"j" * 70)
    tracer.frame(b"j" * 30)
    tracer.frame_skipped()
    tracer.input_ended(ago=0.5)
    clock.now += 0.4
    tracer.audio_out(PCM_OUT)
    clock.now += 3
    tracer.audio_out(PCM_OUT)
    assert records == []
    tracer.turn_complete()
    assert only(records, "turn") == {
        "n": 1,
        "first_ms": 900,
        "audio_in_ms": 200,
        "audio_out_ms": 200,
        "frames": 2,
        "frame_bytes": 100,
        "frames_skipped": 1,
        "end": "complete",
    }


def test_each_turn_counts_for_itself(tracer, records, clock):
    tracer.input_ended()
    tracer.audio_in(PCM_IN)
    tracer.audio_out(PCM_OUT)
    tracer.turn_complete()
    clock.now += 60
    tracer.audio_out(PCM_OUT)  # it goes on by itself: nobody was waiting
    tracer.turn_complete()
    first, second = all_of(records, "turn")
    assert (first["n"], first["first_ms"], first["audio_in_ms"]) == (1, 0, 100)
    assert (second["n"], second["first_ms"], second["audio_in_ms"]) == (2, None, 0)


def test_a_call_is_a_first_output_too(tracer, records, clock):
    tracer.input_ended()
    clock.now += 0.7
    tracer.call_arrived("a", "move", {})
    clock.now += 5
    tracer.audio_out(PCM_OUT)
    tracer.turn_complete()
    assert only(records, "turn")["first_ms"] == 700


def test_a_note_is_input_as_well(tracer, records, clock):
    tracer.note("[skyhand] Go on")
    clock.now += 0.3
    tracer.audio_out(PCM_OUT)
    tracer.turn_complete()
    assert only(records, "turn")["first_ms"] == 300


def test_an_interrupted_turn_ends_once(tracer, records):
    tracer.audio_out(PCM_OUT)
    tracer.interrupted()
    tracer.turn_complete()  # the API sends it after an interruption as well
    assert only(records, "turn")["end"] == "interrupted"


def test_a_turn_open_when_the_connection_goes_is_lost(tracer, records):
    tracer.audio_out(PCM_OUT)
    tracer.dropped()
    tracer.dropped()
    assert only(records, "turn")["end"] == "lost"
    tracer.connect(**SETUP)
    tracer.audio_out(PCM_OUT)
    tracer.turn_complete()
    assert [turn["n"] for turn in all_of(records, "turn")] == [1, 2]  # one count per session


def test_without_a_turn_nothing_is_lost(tracer, records):
    tracer.audio_in(PCM_IN)
    tracer.input_ended()
    tracer.dropped()
    assert records == []


def test_usage_belongs_to_the_latest_turn(tracer, records):
    tracer.usage({"prompt": 1})
    tracer.audio_out(PCM_OUT)
    tracer.usage({"prompt": 2})
    tracer.turn_complete()
    tracer.usage({"prompt": 3, "prompt_by": {"text": 3}})
    tracer.usage({})  # the message had no counts
    assert all_of(records, "usage") == [
        {"turn": 0, "prompt": 1},
        {"turn": 1, "prompt": 2},
        {"turn": 1, "prompt": 3, "prompt_by": {"text": 3}},
    ]


# --- calls


def test_a_call_with_every_step(tracer, records, clock):
    def after(seconds, mark, *args):
        clock.now += seconds
        mark(*args)

    tracer.call_arrived("a", "press_keys", {"keys": ["enter"]})
    after(0.1, tracer.call_started, "a", True)
    after(0.2, tracer.asked, "a")
    after(4.0, tracer.answered, "a", "voice")
    after(0.3, tracer.input_sent, "a")
    after(0.5, tracer.seen, "a")
    tracer.call_result("a", {"ok": True})
    after(0.05, tracer.told, "a", {"sent": True, "screen_changed": True}, b"jpeg!")
    assert records == []
    tracer.call_ended("a")
    assert only(records, "call") == {
        "id": "a",
        "turn": 1,
        "name": "press_keys",
        "args": {"keys": ["enter"]},
        "risky": True,
        "approval": "voice",
        "wait_ms": 100,
        "approval_ms": 4000,
        "act_ms": 500,  # without the wait for the user
        "look_ms": 500,
        "total_ms": 5150,
        "result": {"ok": True},
        "told": {"sent": True, "screen_changed": True},
        "picture_bytes": 5,
        "withdrawn": False,
    }


def test_a_plain_call_was_not_asked_about(tracer, records):
    tracer.call_arrived("a", "move", {"x": 1})
    tracer.call_started("a", False)
    tracer.input_sent("a")
    tracer.call_result("a", {"ok": True})
    tracer.told("a", {"sent": True})
    tracer.call_ended("a")
    call = only(records, "call")
    assert (call["risky"], call["approval"], call["approval_ms"]) == (False, None, None)
    assert (call["look_ms"], call["picture_bytes"]) == (None, 0)


def test_a_refused_call(tracer, records, clock):
    tracer.call_arrived("a", "click", {})
    tracer.call_started("a", True)
    tracer.asked("a")
    clock.now += 30
    tracer.answered("a", None)
    tracer.call_result("a", {"error": "user did not approve"})
    tracer.call_ended("a")
    tracer.call_ended("a")
    call = only(records, "call")
    assert (call["approval"], call["approval_ms"], call["act_ms"]) == ("refused", 30_000, None)
    assert call["result"] == {"error": "user did not approve"}


def test_a_call_that_never_started(tracer, records, clock):
    """Stopped while it waited, or refused as one too many."""
    tracer.call_arrived("a", "click", {})
    clock.now += 2
    tracer.call_result("a", {"error": "busy"})
    tracer.told("a", {"error": "busy"})
    tracer.call_ended("a")
    call = only(records, "call")
    assert (call["wait_ms"], call["total_ms"], call["risky"]) == (None, 2000, None)
    assert call["told"] == {"error": "busy"}


def test_a_withdrawn_call_that_waited_is_over(tracer, records):
    for name in "abc":
        tracer.call_arrived(name, "move", {})
    tracer.call_started("a", False)
    tracer.withdrawn(["a", "b", "unknown"])
    assert [(call["id"], call["withdrawn"]) for call in all_of(records, "call")] == [("b", True)]
    tracer.input_sent("a")  # it ran all the same
    tracer.call_result("a", {"ok": True})
    tracer.call_ended("a")
    ran = all_of(records, "call")[1]
    assert (ran["id"], ran["withdrawn"], ran["result"]) == ("a", True, {"ok": True})
    assert ran["told"] is None


@pytest.mark.parametrize("spared", [True, False])
def test_an_interruption_withdraws_what_it_does_not_spare(tracer, records, spared):
    tracer.call_arrived("a", "click", {})
    tracer.call_arrived("b", "click", {})
    tracer.call_started("a", True)
    tracer.interrupted(spare_running=spared)
    assert [call["id"] for call in all_of(records, "call")] == ["b"]
    tracer.call_ended("a")
    assert all_of(records, "call")[1]["withdrawn"] is not spared


def test_a_call_asked_for_again_stays_one_call(tracer, records):
    tracer.call_arrived("a", "click", {"x": 1})
    tracer.call_started("a", True)
    tracer.withdrawn(["a"])
    tracer.call_repeated("b", "a")
    tracer.call_result("a", {"ok": True})
    tracer.told("b", {"sent": True}, b"12")
    tracer.call_ended("a")
    call = only(records, "call")
    assert (call["id"], call["told"], call["picture_bytes"]) == ("a", {"sent": True}, 2)
    assert call["withdrawn"] is True


def test_calls_cut_by_a_lost_connection(tracer, records, clock):
    tracer.call_arrived("a", "click", {})
    tracer.call_arrived("b", "click", {})
    tracer.call_started("a", True)
    tracer.asked("a")
    clock.now += 1
    tracer.call_result("a", {"error": "stopped"})
    tracer.dropped()
    tracer.call_ended("a")
    first, second = all_of(records, "call")
    assert (first["result"], first["approval_ms"]) == ({"error": "stopped"}, 1000)
    assert first["approval"] is None  # nobody had answered
    assert (second["result"], second["told"], second["withdrawn"]) == (None, None, False)
    assert only(records, "turn")["end"] == "lost"


def test_an_id_used_twice_still_gives_two_records(tracer, records):
    tracer.call_arrived(None, "move", {"x": 1})
    tracer.call_arrived(None, "move", {"x": 2})
    tracer.call_ended(None)
    assert [call["args"]["x"] for call in all_of(records, "call")] == [1, 2]


def test_marks_of_an_unknown_call_are_ignored(tracer, records):
    tracer.call_started("x", True)
    tracer.asked("x")
    tracer.answered("x", "voice")
    tracer.input_sent("x")
    tracer.seen("x")
    tracer.call_result("x", {})
    tracer.told("x", {})
    tracer.call_repeated("y", "x")
    tracer.call_ended("x")
    assert records == []
    tracer.note("still tracing")
    assert records


# --- never a picture, never in the way


def test_of_bytes_only_the_length_is_kept(tracer, records):
    args = {"a": b"12345", "b": [bytearray(3), (memoryview(b"xy"),)], b"key": {"c": b""}}
    tracer.call_arrived("a", "click", args)
    tracer.call_ended("a")
    assert only(records, "call")["args"] == {"a": 5, "b": [3, [2]], "3": {"c": 0}}


def test_what_json_cannot_hold_is_named_by_type_only(tracer, records):
    class Odd:
        def __repr__(self):
            return "secret"

    tracer.usage({"odd": Odd(), "set": {1}})
    assert only(records, "usage") == {"turn": 0, "odd": "<Odd>", "set": "<set>"}
    json.dumps(records)


def test_a_record_does_not_change_afterwards(tracer, records):
    args = {"keys": ["a"]}
    tracer.call_arrived("a", "press_keys", args)
    args["keys"].append("b")
    tracer.call_ended("a")
    assert only(records, "call")["args"] == {"keys": ["a"]}


def test_without_a_sink_nothing_is_collected(clock):
    tracer = Tracer(None, clock)
    tracer.connect(**SETUP)
    tracer.audio_out(PCM_OUT)
    tracer.call_arrived("a", "click", {})
    assert not tracer.on
    assert (tracer._turn, tracer._calls) == (None, {})


def test_a_sink_that_raises_ends_tracing_and_nothing_else(clock, caplog):
    seen = []

    def sink(kind, data):
        seen.append(kind)
        raise OSError("/home/someone/secret")

    tracer = Tracer(sink, clock)
    tracer.call_arrived("a", "click", {})
    tracer.note("one")
    tracer.note("two")
    tracer.dropped()
    assert seen == ["note"] and not tracer.on
    assert "OSError" in caplog.text and "secret" not in caplog.text


def test_a_failure_of_its_own_ends_tracing_too(records):
    def clock():
        raise RuntimeError("no time")

    tracer = Tracer(lambda *record: records.append(record), clock)
    tracer.connect(**SETUP)
    tracer.note("x")
    assert records == [] and not tracer.on
