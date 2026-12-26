"""Statistics from made-up traces."""

import time
from datetime import datetime

import pytest

from skyhand import stats, usage

NOON = datetime(2026, 12, 25, 12).timestamp()  # local time, as the days are
DAY = 24 * 3600
OK = {"ok": True}
DENIED = {"error": "user did not approve"}


def event(kind, session=1, at=NOON, **data):
    return {"session_id": session, "at": at, "kind": kind, "data": data}


def connect(session=1, model="gemini-4-live", **more):
    return event("connect", session, model=model, **more)


def turn(first_ms=None, end="complete", **more):
    return event("turn", n=1, first_ms=first_ms, end=end, **more)


def call(
    name="click", result=OK, total_ms=100, approval=None, approval_ms=None, told=None, **where
):
    return event(
        "call",
        name=name,
        result=result,
        total_ms=total_ms,
        approval=approval,
        approval_ms=approval_ms,
        told=told,
        **where,
    )


def test_no_events_are_zeros_and_nothing_measured():
    nothing = {"p50": None, "p95": None}
    assert stats.summarise([], 30) == {
        "days": 30,
        "sessions": 0,
        "connections": {"tried": 0, "lost": 0, "fatal": 0},
        "turns": {"count": 0, "interrupted": 0, "first_ms": nothing},
        "calls": [],
        "approvals": {"asked": 0, "allowed": 0, "ms": nothing},
        "tokens": None,
        "cost_usd": None,
        "by_day": [],
    }


def test_connections_and_sessions():
    events = [
        connect(1),
        event("connected", 1, ms=5),
        event("lost", 1, detail="x", fatal=False),
        connect(1),
        connect(2),
        event("lost", 2, detail="x", fatal=True),
    ]
    summary = stats.summarise(events, 7)
    assert (summary["days"], summary["sessions"]) == (7, 2)
    assert summary["connections"] == {"tried": 3, "lost": 2, "fatal": 1}


def test_turns():
    events = [turn(100), turn(300, "interrupted"), turn(None, "lost"), turn(200)]
    assert stats.summarise(events, 30)["turns"] == {
        "count": 4,
        "interrupted": 1,
        "first_ms": {"p50": 200, "p95": 290},
    }


@pytest.mark.parametrize(
    ("values", "expected"),
    [([], (None, None)), ([7], (7, 7)), ([1, 2], (2, 2)), (list(range(101)), (50, 95))],
)
def test_percentiles(values, expected):
    found = stats.percentiles(values)
    assert (found["p50"], found["p95"]) == expected
    assert all(value is None or type(value) is int for value in found.values())


def test_calls_by_tool_the_most_used_first():
    events = [
        call("type_text", total_ms=50),
        call("click", total_ms=1000, approval="voice", approval_ms=900),
        call("click", total_ms=300, told={"screen_changed": False}),
        call("click", {"error": "not clicked"}, total_ms=2, told={"error": "not clicked"}),
        call("click", total_ms=200, told={"screen_changed": True}),
    ]
    assert stats.summarise(events, 30)["calls"] == [
        # Of the calls that went through: a refusal at once is no measure of speed.
        {
            "name": "click",
            "count": 4,
            "errors": 1,
            "unchanged": 1,
            "ms": {"p50": 200, "p95": 290},
        },
        {
            "name": "type_text",
            "count": 1,
            "errors": 0,
            "unchanged": 0,
            "ms": {"p50": 50, "p95": 50},
        },
    ]


def test_a_refusal_by_the_user_is_an_approval_refused_and_no_error():
    events = [
        call(result=OK, approval="voice", approval_ms=1000),
        call(result=OK, approval="button", approval_ms=3000),
        call(result=DENIED, approval="refused", approval_ms=2000),
        call(result=DENIED, approval="button", approval_ms=2000),  # then taken back
        call(result={"error": "too fast"}),
    ]
    summary = stats.summarise(events, 30)
    assert summary["approvals"] == {"asked": 4, "allowed": 2, "ms": {"p50": 2000, "p95": 2850}}
    assert summary["calls"][0]["errors"] == 1


def test_a_call_that_the_model_took_back_before_it_ran_is_no_error():
    [tool] = stats.summarise([call(result=None, withdrawn=True)], 30)["calls"]
    assert (tool["count"], tool["errors"], tool["ms"]["p50"]) == (1, 0, None)


def test_what_is_unknown_or_incomplete_is_skipped():
    good = [connect(), turn(100), call()]
    bad = [
        event("weather", session=5, sun=True),
        event("turn", session=5),
        event("call", session=5, name="click"),
        event("call", session=5, name=["click"], result=OK, total_ms=1),
        event("call", session=5, name="click", result="ok", total_ms=1),
        event("call", session=5, name="click", result=OK, total_ms=None),
        event("lost", session=5),
        event("usage", session=5),
        {"session_id": 5, "at": NOON, "kind": "turn", "data": None},
        {"session_id": 5, "kind": "turn"},
        {},
    ]
    assert stats.summarise(good + bad, 30) == stats.summarise(good, 30)


def test_days_are_local_and_in_order(monkeypatch):
    monkeypatch.setenv("TZ", "Asia/Ho_Chi_Minh")
    time.tzset()
    try:
        late = datetime(2026, 12, 24, 23, 30).timestamp()  # in UTC still the 24th, at 16:30
        early = datetime(2026, 12, 25, 0, 30).timestamp()  # in UTC the 24th as well
        events = [
            call(result={"error": "x"}, session=1, at=early),
            call(session=2, at=early),
            call(session=1, at=late),
        ]
        assert stats.summarise(events, 30)["by_day"] == [
            {"day": "2026-12-24", "sessions": 1, "calls": 1, "errors": 0},
            {"day": "2026-12-25", "sessions": 1, "calls": 2, "errors": 1},
        ]
    finally:
        monkeypatch.undo()
        time.tzset()


def tokens(session=1, turn=1, prompt=1_000_000, response=0, **more):
    return event(
        "usage", session, turn=turn, prompt=prompt, prompt_by={"text": prompt}, response=response
    )


def test_tokens_wait_until_it_is_known_how_they_add_up():
    summary = stats.summarise([connect(), tokens()], 30)
    assert (summary["tokens"], summary["cost_usd"]) == (None, None)


def test_tokens_and_cost_are_counted_by_connection(monkeypatch):
    monkeypatch.setattr(usage, "ADDS_UP", "last_of_connection")
    events = [
        connect(1),
        tokens(1),
        connect(2),
        tokens(2, prompt=2_000_000),  # sessions may overlap
        tokens(1, prompt=3_000_000),
        connect(1),
        tokens(1, prompt=4_000_000),
    ]
    summary = stats.summarise(events, 30)
    assert summary["tokens"] == {"prompt": 9_000_000, "response": 0}
    assert summary["cost_usd"] == pytest.approx(9 * 0.75)


def test_one_model_without_a_price_leaves_the_cost_unknown(monkeypatch):
    monkeypatch.setattr(usage, "ADDS_UP", "sum")
    summary = stats.summarise([connect(1), tokens(1), connect(2, "other"), tokens(2)], 30)
    assert summary["tokens"] == {"prompt": 2_000_000, "response": 0}
    assert summary["cost_usd"] is None


def test_usage_without_its_connection_is_left_out(monkeypatch):
    """The start of that session is older than the days asked for."""
    monkeypatch.setattr(usage, "ADDS_UP", "sum")
    summary = stats.summarise([tokens(1), connect(2), tokens(2)], 30)
    assert summary["tokens"]["prompt"] == 1_000_000
    assert summary["cost_usd"] == pytest.approx(0.75)
