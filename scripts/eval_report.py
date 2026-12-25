"""Success rates of evaluation runs, and whether a change made them worse.

    eval_report.py show RUN...
    eval_report.py compare --base RUN... --new RUN...

RUN is a folder that scripts/eval.py wrote, or its result.json. Runs are pooled, and
a rate comes with its 95% Wilson interval. compare gives the difference with its Newcombe
interval and exits with 0 for "better" or "no clear difference", 1 for "worse" and
2 if the runs cannot be compared.

The intervals take attempts as independent. Repeats of one task are not, so the
truth is a little less certain than they say.
"""

import argparse
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

from skyhand.stats import percentiles

_SCHEMA = 1
_Z = 1.959964  # 95%, two-sided
_ENOUGH = 90  # attempts a side: three runs of 30 tasks
_USUAL = 0.9  # the rate from which a fall is judged
_SETUP = ("model", "level", "language")
_TYPES = {
    "commit": str,
    "model": str,
    "language": str,
    "level": str,
    "tasks_hash": str,
    "total": int,
    "stopped": (str, type(None)),
    "results": list,
}


class NotComparable(Exception):
    """Says why, for the user."""


def wilson(passed: int, attempts: int) -> tuple[float, float]:
    """The 95% interval of a success rate."""
    rate, square = passed / attempts, _Z**2
    centre = rate + square / (2 * attempts)
    spread = _Z * math.sqrt(rate * (1 - rate) / attempts + square / (4 * attempts**2))
    scale = 1 + square / attempts
    low = 0.0 if passed == 0 else (centre - spread) / scale
    high = 1.0 if passed == attempts else (centre + spread) / scale
    return low, high


def newcombe(base: tuple[int, int], new: tuple[int, int]) -> tuple[float, float]:
    """The 95% interval of the new rate minus the old; each is (passed, attempts)."""
    old_rate, new_rate = base[0] / base[1], new[0] / new[1]
    old_low, old_high = wilson(*base)
    new_low, new_high = wilson(*new)
    change = new_rate - old_rate
    return (
        change - math.hypot(new_rate - new_low, old_high - old_rate),
        change + math.hypot(new_high - new_rate, old_rate - old_low),
    )


def verdict(base: tuple[int, int], new: tuple[int, int]) -> str:
    low, high = newcombe(base, new)
    return "worse" if high < 0 else "better" if low > 0 else "no clear difference"


def certain_fall(attempts: int) -> int | None:
    """The most that may still pass, after 90% did, for the fall to be certain."""
    base = round(_USUAL * attempts), attempts
    falls = (n for n in range(base[0], -1, -1) if verdict(base, (n, attempts)) == "worse")
    return next(falls, None)


# --- reading runs


def load(path: str) -> dict:
    file = Path(path)
    file = file / "result.json" if file.is_dir() else file
    try:
        run = json.loads(file.read_text(encoding="utf-8"))
    except (OSError, ValueError, RecursionError) as exc:
        raise NotComparable(f"cannot read {file}: {type(exc).__name__}") from None
    if not isinstance(run, dict) or run.get("schema") != _SCHEMA:
        raise NotComparable(f"{file} is not of schema {_SCHEMA}")
    whole = all(name in run and isinstance(run[name], type_) for name, type_ in _TYPES.items())
    if not whole or not all(map(_is_result, run["results"])):
        raise NotComparable(f"{file} is damaged")
    return run


def _is_result(result: object) -> bool:
    return (
        isinstance(result, dict)
        and isinstance(result.get("id"), str)
        and isinstance(result.get("passed"), bool)
        and isinstance(result.get("why", ""), str)
        and isinstance(result.get("seconds"), (int, float) if result["passed"] else object)
    )


def _is_cut(run: dict) -> bool:
    return run["stopped"] is not None or len(run["results"]) != run["total"]


def _check_pool(runs: list[dict]) -> None:
    """Whether the runs can be counted together, or against each other."""
    if any(map(_is_cut, runs)):
        raise NotComparable("a run stopped early: which tasks it did is no fair sample")
    if not all(run["results"] for run in runs):
        raise NotComparable("a run has no attempts")
    if len({(run["tasks_hash"], *sorted(r["id"] for r in run["results"])) for run in runs}) > 1:
        raise NotComparable("the runs did different tasks")


# --- writing reports


def _safe(text: str) -> str:
    """On one line and unable to control the terminal: a page or the model may have written it."""
    return "".join(c if c.isprintable() else " " for c in text)


def _results(runs: list[dict]) -> list[dict]:
    return [result for run in runs for result in run["results"]]


def _score(results: list[dict]) -> tuple[int, int]:
    return sum(result["passed"] for result in results), len(results)


def _rate(score: tuple[int, int]) -> str:
    low, high = wilson(*score)
    return f"{score[0]}/{score[1]}  {score[0] / score[1]:.1%} ({low * 100:.1f}–{high * 100:.1f}%)"


def _row(name: str, results: list[dict], width: int) -> str:
    # In ms, as percentiles() rounds to whole numbers.
    times = percentiles(result["seconds"] * 1000 for result in results if result["passed"])
    taken = ""
    if times["p50"] is not None:
        taken = f"  median {times['p50'] / 1000:.1f} s, p95 {times['p95'] / 1000:.1f} s"
    return f"{name:<{width}}  {_rate(_score(results))}{taken}"


def _setup(runs: list[dict]) -> str:
    commits = {run["commit"] + ("+changes" if run.get("dirty") else "") for run in runs}
    parts = [commits, *({run[name] for run in runs} for name in _SETUP)]
    return _safe(", ".join("/".join(sorted(part)) for part in parts))


def _differences(runs: list[dict]) -> list[str]:
    found = {name: sorted({run[name] for run in runs}) for name in _SETUP}
    return [
        _safe(f"Note: the {name} differs ({', '.join(values)}), and may be the reason.")
        for name, values in found.items()
        if len(values) > 1
    ]


def _limits(attempts: int) -> list[str]:
    if attempts >= _ENOUGH:
        return []
    fall = certain_fall(attempts)
    seen = (
        f"only a fall from {_USUAL:.0%} to {fall / attempts:.0%} or lower is certain"
        if fall is not None
        else "no fall is certain"
    )
    advice = f"Use at least {_ENOUGH} attempts, such as three runs."
    return [f"With {attempts} attempts a side {seen}: less cannot be told from chance. {advice}"]


def show(runs: list[dict]) -> str:
    """The report on these runs together. A run cut short is shown only on its own."""
    if len(runs) > 1:
        _check_pool(runs)
    lines = [f"{len(runs)} run(s): {_setup(runs)}", *_differences(runs)]
    results = _results(runs)
    if _is_cut(runs[0]):
        reason = _safe(runs[0]["stopped"] or "for a reason not written down")
        lines.append(
            f"STOPPED EARLY: {reason}. Only {len(results)} of {runs[0]['total']} tasks done; "
            "do not compare this run."
        )
    if not results:
        return "\n".join([*lines, "There were no attempts."])
    groups = defaultdict(list)
    for result in results:
        groups[_safe(result["id"].split("-")[0])].append(result)
    width = max(map(len, ["all", *groups]))
    lines += ["", _row("all", results, width)]
    lines += [_row(name, groups[name], width) for name in sorted(groups)]
    failed = sorted((r["id"], r.get("why", "")) for r in results if not r["passed"])
    if failed:
        lines += ["", "Failures:", *(_safe(f"  {id}: {why}") for id, why in failed)]
    if limits := _limits(len(results)):
        lines += ["", *limits]
    return "\n".join(lines)


def compare(base: list[dict], new: list[dict]) -> tuple[str, str]:
    """The report, and the verdict in it."""
    _check_pool([*base, *new])
    old, now = _score(_results(base)), _score(_results(new))
    low, high = newcombe(old, now)
    change = now[0] / now[1] - old[0] / old[1]
    found = verdict(old, now)
    lost = [_safe(id) for id in _always(base, True) if id in _always(new, False)]
    lines = [
        f"base  {_rate(old)}  {len(base)} run(s): {_setup(base)}",
        f"new   {_rate(now)}  {len(new)} run(s): {_setup(new)}",
        *_differences([*base, *new]),
        f"Difference: {change * 100:+.1f} points ({low * 100:+.1f} to {high * 100:+.1f})",
        f"Tasks that always passed and now never do: {', '.join(lost) or 'none'}",
        *_limits(min(old[1], now[1])),
        "Repeats of a task are not independent, so the truth is a little less certain than this.",
        f"Verdict: {found}",
    ]
    return "\n".join(lines), found


def _always(runs: list[dict], passed: bool) -> list[str]:
    """The tasks with that outcome in every attempt."""
    outcomes = defaultdict(set)
    for result in _results(runs):
        outcomes[result["id"]].add(result["passed"])
    return sorted(id for id, seen in outcomes.items() if seen == {passed})


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    commands = parser.add_subparsers(dest="command", required=True)
    showing = commands.add_parser("show", help="the success rate of some runs together")
    showing.add_argument("runs", nargs="+", metavar="RUN")
    comparing = commands.add_parser("compare", help="whether the new runs are worse")
    comparing.add_argument("--base", nargs="+", required=True, metavar="RUN")
    comparing.add_argument("--new", nargs="+", required=True, metavar="RUN")
    args = parser.parse_args(argv)
    try:
        if args.command == "show":
            print(show([load(path) for path in args.runs]))
            return 0
        text, found = compare(*([load(path) for path in side] for side in (args.base, args.new)))
    except NotComparable as exc:
        print(f"Not comparable: {_safe(str(exc))}", file=sys.stderr)
        return 2
    print(text)
    return int(found == "worse")


if __name__ == "__main__":
    sys.exit(main())
