"""The trial on two monitors, itself tried on a compositor that exists only in the test."""

import importlib.util
from pathlib import Path

import pytest
import test_two_monitors
from evdev import ecodes

desk, apps, seat = (getattr(test_two_monitors, name) for name in ("desk", "apps", "seat"))
_FILE = Path(__file__).parents[1] / "scripts/try_monitors.py"


@pytest.fixture
def script():
    spec = importlib.util.spec_from_file_location("try_monitors", _FILE)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


async def run(script, seat):
    said = []
    passed = await script.trial(seat.desktop, said.append)
    return passed, "\n".join(said)


async def test_all_is_well(script, desk, seat):
    passed, said = await run(script, seat)
    assert passed and "FAIL" not in said
    assert "HDMI-A-1" in said and "eDP-1" in said and "VERDICT: PASS" in said
    assert seat.pressed == [] and seat.keyboard.events == []
    assert not [e for e in seat.log if e[0] == ecodes.EV_KEY]
    assert desk.captures == desk.sessions == 0  # no picture is taken


async def test_one_monitor_is_no_trial(script, desk, seat):
    desk.outputs = [10]
    passed, said = await run(script, seat)
    assert not passed and "both monitors on" in said and seat.log == []


async def test_steps_that_do_not_cross(script, desk, seat):
    desk.push = lambda dx, dy: None
    passed, said = await run(script, seat)
    assert not passed and "FAIL" in said and "VERDICT: FAIL" in said


async def test_absolute_positions_that_land_elsewhere(script, desk, seat):
    point = desk.point
    desk.point = lambda x, y: point(x / 2, y)
    passed, said = await run(script, seat)
    assert not passed and "VERDICT: FAIL" in said


async def test_a_compositor_that_does_not_say_where_the_pointer_is(script, desk, seat):
    desk._show_cursor = lambda session, name: setattr(
        desk, "cursor_sessions", desk.cursor_sessions + 1
    )
    passed, said = await run(script, seat)
    assert not passed and "does not say which monitor" in said
