"""Numbers for the dashboard, from the records of traces. Pure: no clock, no files.

They say what was sent and how long it took, never whether it worked.
"""

import math
from collections import Counter, defaultdict
from collections.abc import Iterable
from datetime import datetime

from . import usage

_DENIED = "user did not approve"  # as live.py answers a call


def summarise(events: list[dict], days: int) -> dict:
    """What GET /api/stats answers. events: as History.traces_since gives them.

    Records of an unknown kind, or without what is counted here, are skipped.
    """
    events = [event for event in events if _is_whole(event)]
    kinds = defaultdict(list)
    for event in events:
        kinds[event["kind"]].append(event["data"])
    turns, calls = kinds["turn"], kinds["call"]
    asked = [call for call in calls if call.get("approval")]
    return {
        "days": days,
        "sessions": len({event["session_id"] for event in events}),
        "connections": {
            "tried": len(kinds["connect"]),
            "lost": len(kinds["lost"]),
            "fatal": sum(lost["fatal"] is True for lost in kinds["lost"]),
        },
        "turns": {
            "count": len(turns),
            "interrupted": sum(turn["end"] == "interrupted" for turn in turns),
            "first_ms": percentiles(turn.get("first_ms") for turn in turns),
        },
        "calls": _by_tool(calls),
        "approvals": {
            "asked": len(asked),
            "allowed": sum(not _refused(call) for call in asked),
            "ms": percentiles(call.get("approval_ms") for call in asked),
        },
        **_tokens(events),
        "by_day": _by_day(events),
    }


def percentiles(values: Iterable[float | None]) -> dict:
    """The median and the 95th percentile, between the two nearest values; None of nothing."""
    ordered = sorted(value for value in values if _is_number(value))
    return {"p50": _percentile(ordered, 0.5), "p95": _percentile(ordered, 0.95)}


def _percentile(ordered: list[float], share: float) -> int | None:
    if not ordered:
        return None
    place = share * (len(ordered) - 1)
    low, high = ordered[math.floor(place)], ordered[math.ceil(place)]
    return round(low + (high - low) * (place % 1))


def _is_number(value: object) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _is_whole(event: dict) -> bool:
    data = event.get("data")
    if not isinstance(data, dict) or not _is_number(event.get("at")) or "session_id" not in event:
        return False
    match event.get("kind"):
        case "connect":
            return isinstance(data.get("model"), str)
        case "connected" | "note":
            return True
        case "lost":
            return "fatal" in data
        case "turn":
            return "end" in data
        case "usage":
            return _is_number(data.get("prompt")) or _is_number(data.get("response"))
        case "call":
            return (
                isinstance(data.get("name"), str)
                and isinstance(data.get("result", ""), (dict, type(None)))
                and _is_number(data.get("total_ms"))
            )
    return False


def _refused(call: dict) -> bool:
    return call.get("approval") == "refused" or (call["result"] or {}).get("error") == _DENIED


def _failed(call: dict) -> bool:
    """Not if the user refused it, nor if it never ran: then it has no result."""
    return call["result"] is not None and "ok" not in call["result"] and not _refused(call)


def _by_tool(calls: list[dict]) -> list[dict]:
    tools = defaultdict(list)
    for call in calls:
        tools[call["name"]].append(call)
    return [
        {
            "name": name,
            "count": len(its),
            "errors": sum(map(_failed, its)),
            "unchanged": sum(
                (call.get("told") or {}).get("screen_changed") is False for call in its
            ),
            # Only of those that went through: most others are refused at once.
            "ms": percentiles(
                call["total_ms"] - (call.get("approval_ms") or 0)
                for call in its
                if "ok" in (call["result"] or {})
            ),
        }
        for name, its in sorted(tools.items(), key=lambda item: (-len(item[1]), item[0]))
    ]


def _tokens(events: list[dict]) -> dict:
    connections: dict[object, list] = {}  # session -> [model, usages] of its latest
    seen = []
    for event in events:
        session, data = event["session_id"], event["data"]
        if event["kind"] == "connect":
            connections[session] = [data["model"], []]
            seen.append(connections[session])
        # Without the start of its connection, it is not known what to add it to.
        elif event["kind"] == "usage" and session in connections:
            connections[session][1].append(data)
    if usage.ADDS_UP is None:
        return {"tokens": None, "cost_usd": None}
    reported = [(model, usages) for model, usages in seen if usages]
    totals = Counter(prompt=0, response=0)
    for _, usages in reported:
        for record in usage.counted(usages):
            for name in totals:
                totals[name] += record.get(name) or 0
    costs = [usage.cost(usages, model) for model, usages in reported]
    known = costs and None not in costs
    return {"tokens": dict(totals), "cost_usd": sum(costs) if known else None}


def _by_day(events: list[dict]) -> list[dict]:
    """Only days on which something happened. A session belongs to the day it began."""
    days: dict[str, Counter] = defaultdict(Counter)
    begun = set()
    for event in sorted(events, key=lambda event: event["at"]):
        day = days[datetime.fromtimestamp(event["at"]).date().isoformat()]
        if event["session_id"] not in begun:
            begun.add(event["session_id"])
            day["sessions"] += 1
        if event["kind"] == "call":
            day["calls"] += 1
            day["errors"] += _failed(event["data"])
    return [
        {"day": day, **{name: counts[name] for name in ("sessions", "calls", "errors")}}
        for day, counts in sorted(days.items())
    ]
