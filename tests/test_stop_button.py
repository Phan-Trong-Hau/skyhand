"""The STOP button on the screen, against a compositor that exists only in the test."""

import asyncio
import re
import time
from pathlib import Path

import pytest
from fake_compositor import LAYERS, FakeCompositor

from skyhand import stop_button
from skyhand.safety import Guard
from skyhand.stop_button import StopButton


@pytest.fixture
def desk(tmp_path):
    compositor = FakeCompositor(tmp_path / "wayland")
    yield compositor
    compositor.close()


async def until(true):
    deadline = time.monotonic() + 5
    while not true():
        assert time.monotonic() < deadline
        await asyncio.sleep(0.005)


@pytest.fixture
async def guard(tmp_path, desk):
    """Of a session with the button."""
    guard = Guard()
    guard.pressed, guard.told = 0, []

    def stop():
        guard.pressed += 1
        guard.stop()

    task = asyncio.create_task(
        StopButton(tmp_path / "wayland", guard, stop, guard.told.append).run()
    )
    yield guard
    task.cancel()
    await asyncio.wait([task])


async def test_is_there_while_control_is_on(desk, guard):
    await asyncio.sleep(0.05)
    assert desk.connections == 0
    guard.arm()
    await until(lambda: desk.layer.get("shown"))
    guard.stop()
    desk.gone.clear()
    await until(desk.gone.is_set)
    guard.arm()
    await until(lambda: desk.connections == 2)


async def test_never_takes_the_keyboard(desk, guard):
    guard.arm()
    await until(lambda: desk.layer.get("shown"))
    assert desk.layer["keyboard"] == (0,)
    assert desk.layer["layer"] == 3  # above everything, full screen too


async def test_a_press_stops(desk, guard):
    guard.arm()
    await until(lambda: desk.layer.get("shown"))
    desk.press_button(state=0)
    await asyncio.sleep(0.05)
    assert guard.armed
    desk.press_button()
    await until(lambda: not guard.armed)
    assert guard.pressed == 1


@pytest.mark.parametrize("missing", [LAYERS, "wl_seat"])
async def test_a_desktop_that_cannot_show_it(desk, guard, missing):
    desk.globals = {k: v for k, v in desk.globals.items() if v != missing}
    guard.arm()
    await until(lambda: desk.connections)
    await asyncio.sleep(0.3)
    assert desk.connections == 1 and guard.armed  # it is not asked again and again
    assert guard.told == []  # nobody promised one there


@pytest.mark.parametrize("how", ["closed", "lost"])
async def test_comes_back_when_the_compositor_takes_it_away(desk, guard, how):
    guard.arm()
    await until(lambda: desk.layer.get("shown"))
    if how == "closed":
        desk._event(desk._layer, 1)
    else:
        desk.hang_up()
    await until(lambda: desk.connections == 2 and desk.layer.get("shown"))
    await until(lambda: guard.told == [False, True])


async def test_tells_that_it_cannot_be_shown_and_goes_on_trying(desk, guard, monkeypatch):
    monkeypatch.setattr(stop_button, "_RETRY", 0.05)
    monkeypatch.setattr(stop_button, "_PATIENCE", 0.1)
    desk.refuses_layers = True
    guard.arm()
    await until(lambda: desk.connections >= 3)
    assert guard.told == [False]
    desk.refuses_layers = False
    await until(lambda: desk.layer.get("shown"))
    await until(lambda: guard.told == [False, True])


async def test_a_failed_one_is_not_tried_after_stop(desk, guard):
    desk.refuses_layers = True
    guard.arm()
    await until(lambda: guard.told)
    guard.stop()
    await until(lambda: guard.told == [False, True])  # it is no longer missed
    connections = desk.connections
    await asyncio.sleep(0.8)
    assert desk.connections == connections


async def test_is_gone_with_the_session(tmp_path, desk):
    guard = Guard()
    guard.arm()
    task = asyncio.create_task(StopButton(tmp_path / "wayland", guard, guard.stop).run())
    await until(lambda: desk.layer.get("shown"))
    desk.gone.clear()
    task.cancel()
    await until(desk.gone.is_set)


def test_has_the_colours_of_the_design():
    tokens = (Path(__file__).parents[1] / "docs/design/tokens.css").read_text()
    for name, colour in (("stop", stop_button.RED), ("stop-on", stop_button.WHITE)):
        assert colour in re.search(rf"--{name}: (.*);", tokens)[1]


def test_says_stop_in_the_chosen_language():
    english, vietnamese = stop_button.draw("en"), stop_button.draw("vi")
    assert english.tobytes() != vietnamese.tobytes()
    assert english.size == vietnamese.size


@pytest.mark.parametrize("language", ["en", "vi"])
def test_is_drawn(language):
    image = stop_button.draw(language)
    assert image.size == (stop_button.WIDTH * 2, stop_button.HEIGHT * 2)
    assert image.getpixel((0, 0))[3] == 0  # round
    assert len(set(image.convert("RGB").tobytes())) > 5


@pytest.fixture
async def moving(tmp_path, desk):
    """A button that is to be on the monitor `moving.on`."""
    desk.outputs = [10, 11]
    guard = Guard()
    guard.on, guard.told = "HDMI-A-1", []
    button = StopButton(
        tmp_path / "wayland", guard, guard.stop, guard.told.append, where=lambda: guard.on
    )
    task = asyncio.create_task(button.run())
    yield guard
    task.cancel()
    await asyncio.wait([task])


async def test_is_on_the_monitor_worked_on(desk, moving):
    moving.arm()
    await until(lambda: desk.layer.get("shown"))
    assert desk.layer["output"] == 10
    moving.on = "eDP-1"
    await until(lambda: desk.layer.get("output") == 11 and desk.layer.get("shown"))
    assert moving.told == []  # it is not missing
    desk.press_button()
    await until(lambda: not moving.armed)


async def test_says_so_if_it_cannot_be_on_that_monitor(desk, moving, monkeypatch):
    monkeypatch.setattr(stop_button, "_RETRY", 0.01)
    moving.on = "DP-9"
    moving.arm()
    await until(lambda: moving.told == [False])
    moving.on = "eDP-1"
    await until(lambda: moving.told == [False, True])
    assert desk.layer["output"] == 11


async def test_leaves_the_choice_to_the_compositor_with_one_monitor(desk, guard):
    guard.arm()
    await until(lambda: desk.layer.get("shown"))
    assert desk.layer["output"] is None
