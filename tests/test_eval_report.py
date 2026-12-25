"""scripts/eval_report.py, with made-up runs."""

import importlib.util
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location(
    "skyhand_eval_report", ROOT / "scripts" / "eval_report.py"
)
er = importlib.util.module_from_spec(_spec)
sys.modules["skyhand_eval_report"] = er
_spec.loader.exec_module(er)


def result(id, passed=True, seconds=2.0, why=""):
    return {
        "id": id,
        "passed": passed,
        "seconds": seconds if passed else None,
        "why": why,
        "session": 1,
        "actions": 1,
    }


def run(results, **changes):
    return {
        "schema": 1,
        "commit": "212cb9b",
        "dirty": False,
        "model": "gemini-4-live",
        "language": "vi",
        "level": "needed",
        "tasks_hash": "abc",
        "started_at": 0,
        "stopped": None,
        "total": len(results),
        "results": results,
        **changes,
    }


def runs(passed, attempts, **changes):
    """As many runs of 30 tasks as it takes, of which so many attempts passed."""
    outcomes = [result(f"click-{n % 30}", n < passed) for n in range(attempts)]
    return [run(outcomes[at : at + 30], **changes) for at in range(0, attempts, 30)]


@pytest.fixture
def save(tmp_path):
    def save(*several):
        paths = []
        for data in several:
            folder = tmp_path / f"run{len(list(tmp_path.iterdir()))}"
            folder.mkdir()
            text = data if isinstance(data, str) else json.dumps(data)
            (folder / "result.json").write_text(text, encoding="utf-8")
            paths.append(str(folder))
        return paths

    return save


# --- the statistics


def test_wilson():
    low, high = er.wilson(27, 30)
    assert (round(low * 100, 1), round(high * 100, 1)) == (74.4, 96.5)
    assert er.wilson(0, 10)[0] == 0 and er.wilson(10, 10)[1] == 1


@pytest.mark.parametrize(
    ("base", "new", "verdict"),
    [
        ((81, 90), (71, 90), "worse"),
        ((81, 90), (72, 90), "no clear difference"),
        ((71, 90), (81, 90), "better"),
        ((30, 30), (30, 30), "no clear difference"),
    ],
)
def test_the_verdict_follows_from_the_newcombe_interval(base, new, verdict):
    low, high = er.newcombe(base, new)
    assert low <= new[0] / new[1] - base[0] / base[1] <= high
    assert er.verdict(base, new) == verdict


def test_what_so_many_attempts_can_detect():
    assert er.certain_fall(90) == 71  # of 90, after 81
    assert er.certain_fall(30) < 21
    assert er.certain_fall(1) is None


# --- show


def test_show_pools_runs_by_group():
    first = run([result("click-a", seconds=1), result("type-a", False, why="over 40 seconds")])
    second = run([result("click-a", seconds=3), result("type-a", seconds=9)])
    text = er.show([first, second])
    lines = {line.split()[0]: line for line in text.splitlines() if line}
    assert "3/4" in lines["all"] and "75.0%" in lines["all"] and "30.1–95.4%" in lines["all"]
    assert "2/2" in lines["click"] and "1/2" in lines["type"]
    assert "2.0 s" in lines["click"] and "2.9 s" in lines["click"]  # median and p95
    assert "type-a" in text and "over 40 seconds" in text


def test_show_says_what_too_few_attempts_cannot_tell():
    few, enough = er.show(runs(27, 30)), er.show(runs(81, 90))
    assert "30 attempts" in few and "cannot" in few
    assert "cannot" not in enough


def test_show_of_one_stopped_run_says_so_but_it_is_not_pooled(save, capsys):
    stopped = run([result("click-a")], stopped="you pressed a key", total=36)
    text = er.show([stopped])
    assert "STOPPED EARLY" in text and "you pressed a key" in text and "1 of 36" in text
    assert er.main(["show", *save(stopped, run([result("click-a")]))]) == 2
    assert "stopped early" in capsys.readouterr().err
    assert "no attempts" in er.show([run([], stopped="x", total=36)])


def test_nothing_from_a_run_can_control_the_terminal():
    bad = run([result("click-a", False, why="the page has \x1b[2J\x9b31m\nPASS")])
    text = er.show([bad])
    assert "\x1b" not in text and "\x9b" not in text
    assert not any(line.startswith("PASS") for line in text.splitlines())


# --- compare


@pytest.mark.parametrize(
    ("base", "new", "code", "word"),
    [(81, 71, 1, "worse"), (81, 72, 0, "no clear difference"), (71, 81, 0, "better")],
)
def test_compare(save, capsys, base, new, code, word):
    args = ["compare", "--base", *save(*runs(base, 90)), "--new", *save(*runs(new, 90))]
    assert er.main(args) == code
    out = capsys.readouterr().out
    assert f"Verdict: {word}" in out and "cannot" not in out
    assert f"{base}/90" in out and f"{new}/90" in out


def test_compare_names_tasks_that_never_pass_any_more(save, capsys):
    good = run([result("click-a"), result("click-b"), result("type-c", False)])
    flaky = run([result("click-a"), result("click-b", False), result("type-c", False)])
    broken = run([result("click-a", False), result("click-b", False), result("type-c", False)])
    er.main(["compare", "--base", *save(good, good), "--new", *save(broken, broken)])
    [line] = [x for x in capsys.readouterr().out.splitlines() if "always passed" in x]
    assert "click-a, click-b" in line and "type-c" not in line
    er.main(["compare", "--base", *save(good, flaky), "--new", *save(broken, flaky)])
    [line] = [x for x in capsys.readouterr().out.splitlines() if "always passed" in x]
    assert "click-a" not in line and "click-b" not in line


def test_compare_with_few_runs_says_what_it_cannot_detect(save, capsys):
    er.main(["compare", "--base", *save(*runs(27, 30)), "--new", *save(*runs(27, 30))])
    out = capsys.readouterr().out
    assert "30 attempts a side" in out and "cannot" in out


@pytest.mark.parametrize(
    ("changes", "reason"),
    [
        ({"tasks_hash": "other"}, "different tasks"),
        ({"stopped": "Ctrl+C"}, "stopped early"),
        ({"total": 31}, "stopped early"),
        ({"schema": 2}, "schema"),
        ({"results": [], "total": 0}, "no attempts"),
        ({"results": [result("click-only")], "total": 1}, "different tasks"),  # --only
    ],
)
def test_runs_that_cannot_be_compared(save, capsys, changes, reason):
    base, new = runs(27, 30), [{**runs(27, 30)[0], **changes}]
    assert er.main(["compare", "--base", *save(*base), "--new", *save(*new)]) == 2
    captured = capsys.readouterr()
    assert reason in captured.err and "Verdict" not in captured.out


@pytest.mark.parametrize("bad", ["{", "[]", '{"schema": 1}', '{"schema": 1, "results": [{}]}'])
def test_a_damaged_file_is_not_comparable(save, capsys, bad):
    assert er.main(["show", *save(bad)]) == 2
    assert "result.json" in capsys.readouterr().err
    assert er.main(["show", "/nowhere/at/all"]) == 2


@pytest.mark.parametrize("name", ["model", "level", "language"])
def test_compare_says_if_the_setup_differs(save, capsys, name):
    base, new = save(*runs(27, 30)), save(*runs(27, 30, **{name: "other"}))
    assert er.main(["compare", "--base", *base, "--new", *new]) == 0
    out = capsys.readouterr().out
    assert f"{name} differs" in out and "other" in out


def test_the_file_itself_can_be_given_too(save, capsys):
    [folder] = save(*runs(27, 30))
    assert er.main(["show", f"{folder}/result.json"]) == 0
    assert "27/30" in capsys.readouterr().out
