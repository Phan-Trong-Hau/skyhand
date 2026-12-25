"""The window client, against a compositor that exists only in the test."""

import asyncio
import time

import pytest
from fake_compositor import ACTIVE, INFO, MINIMISED, TOPLEVELS, FakeCompositor, FakeWindow

from skyhand.windows import APP_ID, HasFocus, Windows


@pytest.fixture
def desk(tmp_path):
    compositor = FakeCompositor(tmp_path / "wayland")
    compositor.terminal = FakeWindow("terminal", "~")
    compositor.browser = FakeWindow("brave-browser", "News - Brave")
    compositor.mine = FakeWindow(APP_ID, "skyhand", {ACTIVE})
    compositor.windows = [compositor.terminal, compositor.browser, compositor.mine]
    yield compositor
    compositor.close()


@pytest.fixture
async def windows(tmp_path, desk):
    made = Windows(tmp_path / "wayland", patience=0.3)
    yield made
    made.close()


async def until(true):
    deadline = time.monotonic() + 5
    while not true():
        assert time.monotonic() < deadline
        await asyncio.sleep(0.005)


async def test_knows_the_active_window(desk, windows):
    await windows.open()
    assert windows.active() == (APP_ID, "skyhand")
    desk.focus(desk.browser)
    await until(lambda: windows.active() == ("brave-browser", "News - Brave"))
    desk.rename(desk.browser, "Tin tức - Brave")
    await until(lambda: windows.active() == ("brave-browser", "Tin tức - Brave"))
    desk.focus(None)
    await until(lambda: windows.active() is None)


async def test_waits_for_the_first_states(desk, windows):
    """COSMIC sends them up to a tenth of a second after the windows."""
    desk.late = 3
    await windows.open()
    assert windows.active() == (APP_ID, "skyhand")


async def test_opening_twice_is_one_connection(desk, windows):
    await windows.open()
    await windows.open()
    assert windows.active() and desk.connections == 1


async def test_windows_come_and_go(desk, windows):
    await windows.open()
    for _ in range(30):
        window = FakeWindow("editor")
        desk.open(window)
        desk.focus(window)
        await until(lambda: windows.active() == ("editor", "a title"))
        desk.shut(window)
        await until(lambda: windows.active() is None)
    assert desk.top_id < 30


async def test_keys_go_ahead_in_another_window(desk, windows):
    desk.mine.states, desk.browser.states = set(), {ACTIVE}
    await windows.open()
    await windows.leave()
    assert desk.asked == []


async def test_leaves_for_the_window_used_before(desk, windows):
    """Not the one that the compositor would choose, if that is another."""
    await windows.open()
    desk.focus(desk.terminal)
    await until(lambda: windows.active() == ("terminal", "~"))
    desk.focus(desk.mine)
    desk.passes_focus = False
    await until(lambda: windows.active()[0] == APP_ID)
    await windows.leave()
    assert windows.active() == ("terminal", "~")
    assert desk.asked == [("minimise", APP_ID), ("activate", "terminal")]


async def test_leaves_for_what_the_compositor_chooses(desk, windows):
    """It is not known here what was used before the connection."""
    await windows.open()
    await windows.leave()
    assert windows.active()[0] == "brave-browser"
    assert desk.asked == [("minimise", APP_ID)]


async def test_does_not_bring_back_what_the_user_minimised(desk, windows):
    await windows.open()
    desk.focus(desk.terminal)
    desk.focus(desk.browser)
    await until(lambda: windows.active()[0] == "brave-browser")
    desk.browser.states = {MINIMISED}
    desk.focus(desk.mine)
    desk._tell_states(desk.browser)
    await until(lambda: windows.active()[0] == APP_ID)
    await windows.leave()
    assert windows.active()[0] == "terminal"


async def test_skyhand_alone_leaves_the_desktop(desk, windows):
    """There super can still open the launcher."""
    desk.windows = [desk.mine]
    await windows.open()
    await windows.leave()
    assert windows.active() is None


async def test_cannot_leave(desk, windows):
    desk.obeys = set()
    await windows.open()
    with pytest.raises(HasFocus, match="skyhand"):
        await windows.leave()


async def test_cannot_minimise_but_activate(desk, windows):
    desk.obeys = {"activate"}
    await windows.open()
    desk.focus(desk.terminal)
    desk.focus(desk.mine)
    await windows.leave()
    assert windows.active()[0] == "terminal"


@pytest.mark.parametrize(
    ("app", "title", "ours"),
    [
        ("brave-browser", "skyhand - Brave", True),
        ("firefox", "skyhand — Mozilla Firefox", True),
        ("google-chrome", "skyhand", True),
        ("brave-browser", "skyhand - the project - Brave", False),
        ("com.microsoft.VSCode", "skyhand - Visual Studio Code", False),
        ("console", "skyhand", False),
        (APP_ID, "skyhand – Khoá API", True),
    ],
)
async def test_the_page_in_a_browser_is_skyhand_too(desk, windows, app, title, ours):
    desk.windows = [desk.terminal, FakeWindow(app, title, {ACTIVE})]
    await windows.open()
    desk.focus(desk.terminal)
    desk.focus(desk.windows[0])
    await windows.leave()
    assert (windows.active()[0] == "terminal") is ours
    if app != APP_ID:  # the rest of the browser stays in sight
        assert ("minimise", app) not in desk.asked


async def test_steps_aside_though_another_window_is_active(desk, windows):
    await windows.open()
    desk.focus(desk.terminal)
    await until(lambda: windows.active()[0] == "terminal")
    assert await windows.step_aside()
    assert desk.asked == [("minimise", APP_ID)]
    assert not await windows.step_aside()  # already
    assert desk.asked == [("minimise", APP_ID)]


async def test_shows_itself_and_leaves_for_the_same_window(desk, windows):
    await windows.open()
    desk.focus(desk.terminal)
    await until(lambda: windows.active()[0] == "terminal")
    await windows.step_aside()
    await windows.show()
    assert windows.active()[0] == APP_ID
    assert await windows.step_aside()
    assert windows.active()[0] == "terminal"


@pytest.mark.parametrize("missing", [TOPLEVELS, INFO, "wl_seat"])
async def test_a_compositor_without_the_protocol(desk, windows, missing):
    desk.globals = {k: v for k, v in desk.globals.items() if v != missing}
    await windows.open()
    assert windows.active() is None
    await windows.leave()
    assert not await windows.step_aside()
    await windows.show()


async def test_no_compositor(tmp_path):
    for path in (None, tmp_path / "none"):
        windows = Windows(path)
        await windows.open()
        await windows.leave()
        assert not await windows.step_aside() and windows.active() is None


async def test_a_compositor_that_goes(desk, windows):
    await windows.open()
    desk.close()
    await asyncio.sleep(0.05)
    await windows.leave()
    assert windows.active() is None


async def test_the_answer_is_fresh(desk, windows):
    """Whatever the event loop has not come round to reading counts already."""
    desk.mine.states, desk.browser.states = set(), {ACTIVE}
    await windows.open()
    desk.focus(desk.mine)
    assert windows.active()[0] == APP_ID
