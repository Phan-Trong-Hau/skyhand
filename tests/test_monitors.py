"""Which monitor is worked on, against a compositor that exists only in the test."""

import asyncio
import time

import pytest
from fake_compositor import MANAGER, XDG_OUTPUTS, FakeCompositor, FakeOutput

from skyhand.monitors import Monitor, Monitors, places, step

TOP = Monitor("HDMI-A-1", 0, 0, 1829, 1029)
BOTTOM = Monitor("eDP-1", 0, 1028, 1829, 1029)  # over one row, as 105 % rounds it
RIGHT = Monitor("DP-1", 1829, 200, 1280, 720)


@pytest.fixture
def desk(tmp_path):
    compositor = FakeCompositor(tmp_path / "wayland", outputs=2)
    yield compositor
    compositor.close()


@pytest.fixture
async def monitors(tmp_path, desk):
    made = Monitors(tmp_path / "wayland")
    made.changes = []
    made.on_change = lambda: made.changes.append(made.current)
    yield made
    made.close()


async def until(true):
    deadline = time.monotonic() + 5
    while not true():
        assert time.monotonic() < deadline
        await asyncio.sleep(0.005)


@pytest.mark.parametrize(
    ("layout", "words"),
    [
        ([TOP, BOTTOM], ["top", "bottom"]),
        ([BOTTOM, TOP], ["bottom", "top"]),
        ([TOP, RIGHT], ["left", "right"]),
        ([RIGHT, TOP, Monitor("DP-2", 3109, 0, 100, 900)], ["middle", "left", "right"]),
        ([TOP, BOTTOM, RIGHT], ["1", "3", "2"]),  # in the order of reading
        ([TOP, Monitor("DP-2", 1829, 1029, 800, 600)], ["left", "right"]),
        ([TOP], []),
        ([TOP, TOP._replace(name="DP-2")], []),  # one shows what the other does
        ([TOP, BOTTOM._replace(name="HDMI-A-1")], []),
        ([TOP, BOTTOM._replace(width=0)], []),
    ],
)
def test_monitors_are_called_by_where_they_are(layout, words):
    names = [m.name for m in layout]
    assert places(layout) == dict(zip(names, words, strict=True) if words else ())


def test_the_step_to_the_next_monitor():
    down = step([TOP, BOTTOM], "HDMI-A-1", "eDP-1")
    assert down.push == (0, 1)
    assert down.door[0] == pytest.approx(0.5) and 0.98 < down.door[1] < 1
    assert down.entry[0] == pytest.approx(0.5) and 0 < down.entry[1] < 0.02
    up = step([TOP, BOTTOM], "eDP-1", "HDMI-A-1")
    assert up.push == (0, -1) and up.door[1] < 0.02


def test_the_step_goes_through_the_side_that_both_share():
    """Beside the smaller one there is nothing, where the pointer would stop."""
    there = step([TOP, RIGHT], "HDMI-A-1", "DP-1")
    assert there.push == (1, 0)
    assert 200 / 1029 < there.door[1] < 920 / 1029
    back = step([TOP, RIGHT], "DP-1", "HDMI-A-1")
    assert back.push == (-1, 0) and back.door[1] == pytest.approx(0.5)


def test_the_way_may_lead_over_another_monitor():
    layout = [TOP, BOTTOM, RIGHT]
    assert step(layout, "eDP-1", "DP-1").push == (0, -1)
    assert step(layout, "HDMI-A-1", "DP-1").push == (1, 0)


def test_no_way_to_a_monitor_that_touches_none():
    assert step([TOP, Monitor("DP-2", 1829, 1029, 800, 600)], "HDMI-A-1", "DP-2") is None
    assert step([TOP, RIGHT], "gone", "DP-1") is None


async def test_starts_where_the_pointer_is(desk, monitors):
    desk.pointer = 300, 1500
    await monitors.open()
    await monitors.follow()
    assert (monitors.current, monitors.place) == ("eDP-1", "bottom")
    assert monitors.words == ["top", "bottom"]
    assert monitors.changes == []


async def test_knows_where_the_pointer_is(desk, monitors):
    await monitors.open()
    desk.pointer = 1829 / 4, 1028 + 1029 / 2
    spot = await monitors.pointer()
    assert spot.name == "eDP-1"
    assert abs(spot.x - 250) <= 2 and abs(spot.y - 500) <= 2
    await until(lambda: desk.cursor_sessions == 0)


@pytest.mark.parametrize("pointer", [(900, 1028.2), (1828.8, 300)])
async def test_a_pointer_on_both_or_neither_is_nowhere(desk, monitors, pointer):
    await monitors.open()
    desk.pointer = pointer
    assert await monitors.pointer() is None
    assert not await monitors.is_here()


async def test_one_monitor_is_none_to_choose(desk, monitors):
    desk.outputs = [10]
    await monitors.open()
    assert not await monitors.follow()
    assert (monitors.current, monitors.place, monitors.words) == (None, None, [])


@pytest.mark.parametrize("missing", [MANAGER, XDG_OUTPUTS, "wl_seat", "zcosmic_toplevel_info_v1"])
async def test_a_desktop_that_does_not_tell(desk, monitors, missing):
    desk.globals = {k: v for k, v in desk.globals.items() if v != missing}
    await monitors.open()
    assert monitors.current is None
    assert await monitors.pointer() is None


async def test_no_compositor():
    monitors = Monitors(None)
    await monitors.open()
    assert monitors.current is None
    assert await monitors.pointer() is None


async def test_follows_the_user(desk, monitors):
    await monitors.open()
    await monitors.follow()
    assert monitors.current == "HDMI-A-1"
    desk.pointer = 300, 1500
    assert await monitors.follow()
    assert monitors.current == "eDP-1"
    assert not await monitors.follow()


async def test_does_not_go_back_for_a_pointer_that_stays(desk, monitors):
    """The user approves on the other monitor: the pointer rests there, and is not followed."""
    await monitors.open()
    await monitors.follow()
    with monitors.held():
        desk.pointer = 300, 1500
        assert not await monitors.follow()
    assert not await monitors.follow()
    assert not await monitors.follow()
    assert monitors.current == "HDMI-A-1"
    desk.pointer = 300, 300
    await monitors.follow()
    desk.pointer = 300, 1500
    assert await monitors.follow()


async def test_an_unknown_pointer_moves_nothing(desk, monitors):
    await monitors.open()
    await monitors.follow()
    desk.pointer = 900, 1028.2
    assert not await monitors.follow()
    assert monitors.current == "HDMI-A-1"


async def test_plugging_and_unplugging_is_told(desk, monitors):
    desk.outputs = [10]
    await monitors.open()
    desk.plug(11)
    await until(lambda: monitors.current)
    assert len(monitors.changes) == 1
    desk.unplug(11)
    await until(lambda: len(monitors.changes) == 2)
    assert monitors.current is None


async def test_the_monitor_worked_on_is_unplugged(desk, monitors):
    desk.outputs = [10, 11, 12]
    desk.places[12] = FakeOutput("DP-1", 1829, 0)
    desk.pointer = 300, 1500
    await monitors.open()
    await monitors.follow()
    assert monitors.current == "eDP-1"
    desk.unplug(11)
    await until(lambda: monitors.changes)
    assert monitors.current in ("HDMI-A-1", "DP-1")
    desk.pointer = 2000, 300
    await monitors.follow()
    assert monitors.current == "DP-1"


async def test_another_arrangement_is_a_change(desk, monitors):
    await monitors.open()
    desk.rearrange(11, x=1829, y=0)
    await until(lambda: monitors.changes)
    await until(lambda: monitors.words == ["left", "right"])


async def test_another_size_of_the_only_monitor_is_none(desk, monitors):
    desk.outputs = [10]
    await monitors.open()
    desk.rearrange(10, width=960, height=540)
    await asyncio.sleep(0.05)
    assert await monitors.pointer()  # it has heard
    assert monitors.changes == []


async def test_what_changed_while_the_compositor_was_lost_is_told(desk, monitors):
    await monitors.open()
    desk.hang_up()
    await asyncio.sleep(0.05)
    desk.places[11].x = 1829
    await monitors.pointer()
    assert len(monitors.changes) == 1


async def test_a_silent_compositor_does_not_say_where_the_pointer_is(desk, monitors, monkeypatch):
    monkeypatch.setattr("skyhand.windows._ANSWER", 0.1)
    await monitors.open()
    await monitors.follow()
    desk.busy.set()
    try:
        assert await monitors.pointer() is None
        assert not await monitors.is_here()
    finally:
        desk.busy.clear()


async def test_close_forgets(desk, monitors):
    await monitors.open()
    monitors.close()
    assert (monitors.current, monitors.words) == (None, [])
    assert monitors.changes == []
