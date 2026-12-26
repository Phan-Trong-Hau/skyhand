"""The window client, against a compositor that exists only in the test."""

import asyncio
import socket
import time
from contextlib import nullcontext

import pytest
from fake_compositor import ACTIVE, INFO, MINIMISED, TOPLEVELS, FakeCompositor, FakeWindow

from skyhand.windows import (
    APP_ID,
    HasFocus,
    Moved,
    OtherScreen,
    Unknown,
    UserIsThere,
    Windows,
)


@pytest.fixture
def desk(tmp_path):
    compositor = FakeCompositor(tmp_path / "wayland")
    compositor.terminal = FakeWindow("terminal", "~")
    compositor.browser = FakeWindow("brave-browser", "News - Brave")
    compositor.mine = FakeWindow(APP_ID, "Skyhand", {ACTIVE})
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


async def leaves(windows):
    """It gives the focus away, and says so instead of letting keys through."""
    with pytest.raises(Moved):
        await windows.leave()


async def until_active(windows, wanted):
    """`wanted` is a window, its app, or None."""
    deadline = time.monotonic() + 5
    while (now := await windows.active()) != wanted and not (now and now.app == wanted):
        assert time.monotonic() < deadline
        await asyncio.sleep(0.005)


async def test_knows_the_active_window(desk, windows):
    await windows.open()
    assert await windows.active() == (APP_ID, "Skyhand")
    desk.focus(desk.browser)
    await until_active(windows, ("brave-browser", "News - Brave"))
    desk.rename(desk.browser, "Tin tức - Brave")
    await until_active(windows, ("brave-browser", "Tin tức - Brave"))
    desk.focus(None)
    await until_active(windows, None)


async def test_front_is_the_active_window_as_last_told(desk, windows):
    assert windows.front is None
    await windows.open()
    desk.focus(desk.browser)
    await until_active(windows, "brave-browser")
    assert windows.front is await windows.focus() and windows.front.app == "brave-browser"
    desk.focus(None)
    await until_active(windows, None)
    assert windows.front is None


async def test_counts_the_other_windows_that_become_active(desk, windows):
    await windows.open()
    before = windows.others_focused
    desk.focus(None)
    desk.focus(desk.mine)
    await until_active(windows, APP_ID)
    assert windows.others_focused == before
    desk.focus(desk.browser)  # gone again before anybody looks
    desk.focus(None)
    await until_active(windows, None)
    assert windows.others_focused != before


async def test_a_new_connection_is_a_new_count(desk, windows):
    """What happened in between is not known."""
    await windows.open()
    before = windows.others_focused
    windows.close()
    assert windows.others_focused != before
    await windows.open()
    assert windows.others_focused != before


async def test_waits_for_the_first_states(desk, windows):
    """COSMIC sends them up to a tenth of a second after the windows."""
    desk.late = 3
    await windows.open()
    assert await windows.active() == (APP_ID, "Skyhand")


async def test_opening_twice_is_one_connection(desk, windows):
    await windows.open()
    await windows.open()
    assert await windows.active() and desk.connections == 1


async def test_windows_come_and_go(desk, windows):
    await windows.open()
    for _ in range(30):
        window = FakeWindow("editor")
        desk.open(window)
        desk.focus(window)
        await until_active(windows, ("editor", "a title"))
        desk.shut(window)
        await until_active(windows, None)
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
    await until_active(windows, ("terminal", "~"))
    desk.focus(desk.mine)
    desk.passes_focus = False
    await until_active(windows, APP_ID)
    windows.hand_over()
    await leaves(windows)
    assert await windows.active() == ("terminal", "~")
    assert desk.asked == [("minimise", APP_ID), ("activate", "terminal")]


async def test_leaves_for_what_the_compositor_chooses(desk, windows):
    """It is not known here what was used before the connection."""
    await windows.open()
    await leaves(windows)
    assert (await windows.active())[0] == "brave-browser"
    assert desk.asked == [("minimise", APP_ID)]


async def test_does_not_bring_back_what_the_user_minimised(desk, windows):
    await windows.open()
    desk.focus(desk.terminal)
    desk.focus(desk.browser)
    await until_active(windows, "brave-browser")
    desk.browser.states = {MINIMISED}
    desk.focus(desk.mine)
    desk._tell_states(desk.browser)
    await until_active(windows, APP_ID)
    windows.hand_over()
    await leaves(windows)
    assert (await windows.active())[0] == "terminal"


async def test_skyhand_alone_leaves_the_desktop(desk, windows):
    """There super can still open the launcher."""
    desk.windows = [desk.mine]
    await windows.open()
    await leaves(windows)
    assert await windows.active() is None


async def test_cannot_leave(desk, windows):
    desk.obeys = set()
    await windows.open()
    with pytest.raises(HasFocus, match="Skyhand"):
        await windows.leave()


async def test_cannot_minimise_but_activate(desk, windows):
    desk.obeys = {"activate"}
    await windows.open()
    desk.focus(desk.terminal)
    desk.focus(desk.mine)
    await leaves(windows)
    assert (await windows.active())[0] == "terminal"


@pytest.mark.parametrize(
    ("app", "title", "ours"),
    [
        ("brave-browser", "Skyhand - Brave", True),
        ("firefox", "Skyhand — Mozilla Firefox", True),
        ("google-chrome", "Skyhand", True),
        ("brave-browser", "Skyhand - the project - Brave", False),
        ("com.microsoft.VSCode", "Skyhand - Visual Studio Code", False),
        ("console", "Skyhand", False),
        # A page that an older version served, still open in a tab.
        ("brave-browser", "skyhand - Brave", True),
        ("firefox", "skyhand — Mozilla Firefox", True),
        ("google-chrome", "skyhand", True),
        ("brave-browser", "skyhand - the project - Brave", False),
        ("com.microsoft.VSCode", "skyhand - Visual Studio Code", False),
        ("console", "skyhand", False),
        (APP_ID, "Skyhand – Khoá API", True),
    ],
)
async def test_the_page_in_a_browser_is_skyhand_too(desk, windows, app, title, ours):
    desk.windows = [desk.terminal, FakeWindow(app, title, {ACTIVE})]
    await windows.open()
    desk.focus(desk.terminal)
    desk.focus(desk.windows[0])
    with pytest.raises(Moved) if ours else nullcontext():
        await windows.leave()
    assert ((await windows.active())[0] == "terminal") is ours
    if app != APP_ID:  # the rest of the browser stays in sight
        assert ("minimise", app) not in desk.asked


async def test_steps_aside_though_another_window_is_active(desk, windows):
    await windows.open()
    desk.focus(desk.terminal)
    await until_active(windows, "terminal")
    await windows.step_aside()  # it had no focus to give
    assert desk.asked == [("minimise", APP_ID)] and windows.times_away == 1
    await windows.step_aside()  # already
    assert desk.asked == [("minimise", APP_ID)]


async def test_shows_itself_and_leaves_for_the_same_window(desk, windows):
    await windows.open()
    desk.focus(desk.terminal)
    await until_active(windows, "terminal")
    await windows.step_aside()
    await windows.show()
    assert (await windows.active())[0] == APP_ID
    await windows.step_aside()
    assert (await windows.active())[0] == "terminal"


async def test_the_user_who_goes_to_skyhand_is_not_disturbed(desk, windows):
    await windows.open()
    assert not await windows.user_is_there()  # there already, before anything began
    with pytest.raises(Moved):
        await windows.leave()
    desk.asked.clear()
    desk.focus(desk.mine)
    assert await windows.user_is_there()
    with pytest.raises(UserIsThere):
        await windows.leave()
    with pytest.raises(UserIsThere):
        await windows.step_aside()
    assert desk.asked == []
    desk.focus(desk.browser)
    assert not await windows.user_is_there()
    await windows.leave()


async def in_front_of_the_page(desk, windows):
    """A terminal over a browser that shows the page."""
    desk.browser.title = "Skyhand - Brave"
    desk.windows.remove(desk.mine)
    desk.terminal.states = {ACTIVE}
    await windows.open()
    await windows.active()


def just_acted(windows, presses=True):
    windows.acting(True, presses)
    windows.acting(False)


@pytest.mark.parametrize("how", ["closed", "minimised", "told late"])
async def test_skyhand_left_in_front_by_an_action_is_not_the_user(desk, windows, how):
    await in_front_of_the_page(desk, windows)
    just_acted(windows)
    if how == "closed":
        desk.shut(desk.terminal)
    elif how == "minimised":
        desk.terminal.states = {MINIMISED}
        desk._tell_states(desk.terminal)
    desk.focus(desk.browser)
    if how == "told late":
        assert await windows.user_is_there()
        desk.shut(desk.terminal)
    assert not await windows.user_is_there()


async def test_the_model_going_to_the_tab_of_the_page_is_not_the_user(desk, windows):
    desk.mine.states, desk.browser.states = {MINIMISED}, {ACTIVE}
    await windows.open()
    just_acted(windows)
    desk.rename(desk.browser, "Skyhand - Brave")
    assert not await windows.user_is_there()


async def test_the_user_who_opens_skyhand_right_after_an_action_is_there(desk, windows):
    await in_front_of_the_page(desk, windows)
    just_acted(windows)
    desk.focus(desk.browser)  # the terminal is still open: nothing put skyhand in front
    assert await windows.user_is_there()
    with pytest.raises(UserIsThere):
        await windows.step_aside()


async def test_a_press_explains_one_focus_and_only_while_it_lasts(desk, windows):
    await in_front_of_the_page(desk, windows)
    windows.acting(True, presses=True)
    desk.focus(desk.browser)  # its click on the dock
    assert not await windows.user_is_there()
    desk.focus(desk.terminal)
    assert not await windows.user_is_there()
    desk.focus(desk.browser)
    assert await windows.user_is_there()


async def test_actions_in_a_row_leave_no_time_in_which_the_user_is_missed(desk, windows):
    await in_front_of_the_page(desk, windows)
    for _ in range(3):
        just_acted(windows)
        windows.acting(True, presses=False)  # moving, scrolling or typing chooses no window
        desk.focus(desk.browser)
        assert await windows.user_is_there()
        windows.acting(False)
        desk.focus(desk.terminal)
        assert not await windows.user_is_there()


async def test_a_window_closed_long_after_an_action_proves_nothing(desk, windows, monkeypatch):
    monkeypatch.setattr("skyhand.windows._AFTERMATH", 0)
    await in_front_of_the_page(desk, windows)
    just_acted(windows)
    desk.shut(desk.terminal)
    desk.focus(desk.browser)
    assert await windows.user_is_there()


async def test_notes_when_skyhand_stops_being_active(desk, windows):
    await windows.open()
    assert windows.left_at == float("-inf")
    before = time.monotonic()
    await windows.step_aside()
    gone = windows.left_at
    assert before <= gone <= time.monotonic()
    desk.focus(desk.mine)
    assert await windows.user_is_there()
    desk.focus(desk.browser)
    assert not await windows.user_is_there() and windows.left_at > gone


async def test_tells_whether_the_same_window_is_active_again(desk, windows):
    await windows.open()
    await windows.step_aside()
    before = await windows.focus()
    assert before and not await windows.beside()
    await windows.show()
    assert await windows.focus() is not before and not await windows.beside()
    await windows.step_aside()
    assert await windows.focus() is before
    desk.rename(desk.browser, "another tab")
    assert await windows.focus() is before
    desk.focus(None)
    assert await windows.focus() is None
    desk.mine.states = set()
    desk._tell_states(desk.mine)
    assert await windows.beside()


async def test_the_user_may_hand_over_from_skyhands_window(desk, windows):
    await windows.open()
    await windows.step_aside()
    desk.focus(desk.mine)
    assert await windows.user_is_there()
    windows.hand_over()
    assert not await windows.user_is_there()
    await windows.step_aside()


@pytest.mark.parametrize("for_user", [True, False])
async def test_raised_by_the_program_is_not_by_the_user(desk, windows, for_user):
    await windows.open()
    await windows.step_aside()
    await windows.show(for_user=for_user)
    assert await windows.user_is_there() is for_user


async def test_the_page_coming_up_in_the_browser_is_the_user_too(desk, windows):
    desk.mine.states, desk.browser.states = {MINIMISED}, {ACTIVE}
    await windows.open()
    desk.rename(desk.browser, "Skyhand - Brave")
    assert await windows.user_is_there()


@pytest.mark.parametrize("missing", [TOPLEVELS, INFO, "wl_seat"])
async def test_a_compositor_without_the_protocol(desk, windows, missing):
    desk.globals = {k: v for k, v in desk.globals.items() if v != missing}
    await windows.open()
    assert await windows.active() is None
    await windows.leave()
    await windows.step_aside()
    await windows.show()


async def test_no_wayland_session(caplog):
    windows = Windows(None)
    await windows.open()
    await windows.leave()
    await windows.step_aside()
    assert await windows.active() is None
    assert "keys are not checked" in caplog.text


async def test_a_socket_that_is_missing_or_refuses_lets_no_keys_through(tmp_path, caplog):
    """It may be back in a moment, so it says nothing about what the desktop can do."""
    refusing = tmp_path / "refusing"
    with socket.socket(socket.AF_UNIX) as unheard:
        unheard.bind(str(refusing))
    for path in (tmp_path / "none", refusing):
        windows = Windows(path)
        assert not await windows.open()
        assert "does not answer" in caplog.text
        with pytest.raises(Unknown):
            await windows.leave()
    assert "keys are not checked" not in caplog.text


async def test_a_protocol_error_at_first_does_not_turn_the_check_off(desk, windows):
    desk.refuses_registry = True
    await windows.open()
    with pytest.raises(Unknown):
        await windows.leave()
    desk.refuses_registry = False
    await leaves(windows)


async def test_what_was_missing_is_looked_for_again_in_the_next_session(desk, windows, caplog):
    everything = desk.globals
    desk.globals = {k: v for k, v in everything.items() if v != INFO}
    await windows.open()
    await windows.leave()
    assert "keys are not checked" in caplog.text
    desk.globals = everything
    await windows.open()
    await leaves(windows)


async def test_once_there_it_is_not_taken_for_missing(desk, windows):
    await windows.open()
    desk.globals = {k: v for k, v in desk.globals.items() if v != INFO}
    desk.hang_up()
    with pytest.raises(Unknown):
        await windows.leave()


async def test_a_compositor_that_goes_lets_no_keys_through(desk, windows):
    """Unlike one that never told: what it said last may be wrong by now."""
    await windows.open()
    desk.close()
    with pytest.raises(Unknown):
        await windows.leave()
    assert await windows.active() is None


async def test_a_lost_connection_is_made_anew(desk, windows):
    desk.mine.states, desk.browser.states = set(), {ACTIVE}
    await windows.open()
    desk.hang_up()
    await asyncio.sleep(0.05)
    desk.browser.states, desk.mine.states, desk.obeys = set(), {ACTIVE}, set()
    with pytest.raises(UserIsThere):  # it was not skyhand that brought it up
        await windows.leave()
    assert desk.connections == 2


async def test_a_compositor_that_does_not_answer_lets_no_keys_through(desk, windows, monkeypatch):
    monkeypatch.setattr("skyhand.windows._ANSWER", 0.1)
    desk.mine.states, desk.browser.states = set(), {ACTIVE}
    await windows.open()
    desk.busy.set()
    ticks = 0

    async def tick():
        nonlocal ticks
        while True:
            await asyncio.sleep(0.01)
            ticks += 1

    ticking = asyncio.create_task(tick())
    with pytest.raises(Unknown):
        await windows.leave()
    ticking.cancel()
    assert ticks > 10  # the event loop has not waited, so STOP gets through
    desk.busy.clear()
    await windows.leave()


async def test_nonsense_from_the_compositor(desk, windows):
    await windows.open()
    desk._event(desk.mine.cosmic, 8, b"\1")
    await asyncio.sleep(0.05)
    assert (await windows.active())[0] == APP_ID and desk.connections == 2


async def test_the_answer_is_fresh(desk, windows):
    """Whatever the event loop has not come round to reading counts already."""
    desk.mine.states, desk.browser.states = set(), {ACTIVE}
    await windows.open()
    desk.focus(desk.mine)
    assert (await windows.active())[0] == APP_ID


async def test_finds_the_window_of_an_application_used_last(desk, windows):
    other = FakeWindow("Terminal", "another")
    desk.windows.insert(0, other)
    await windows.open()
    desk.focus(desk.terminal)
    await until_active(windows, ("terminal", "~"))
    assert (await windows.find({"terminal"})).title == "~"
    desk.focus(other)
    await until_active(windows, ("Terminal", "another"))
    assert (await windows.find({"terminal"})).title == "another"
    assert await windows.find({"editor"}) is None


async def test_never_finds_skyhands_own_window(desk, windows):
    desk.browser.title = "Skyhand - Brave"
    await windows.open()
    assert await windows.find({APP_ID.casefold(), "brave-browser"}) is None


async def test_activates_a_window_even_a_minimised_one(desk, windows):
    desk.terminal.states = {MINIMISED}
    await windows.open()
    assert await windows.activate(await windows.find({"terminal"})) is True
    assert desk.asked == [("restore", "terminal"), ("activate", "terminal")]
    assert await windows.active() == ("terminal", "~")


async def test_says_so_when_a_window_does_not_become_active(desk, windows):
    desk.obeys.discard("activate")
    await windows.open()
    assert await windows.activate(await windows.find({"terminal"})) is False


async def test_a_window_lost_with_the_connection_is_not_called_active(desk, windows):
    await windows.open()
    found = await windows.find({"terminal"})
    desk.busy.set()
    try:
        assert await windows.activate(found) is False
    finally:
        desk.busy.clear()


async def test_windows_that_are_not_known_cannot_be_found(desk, windows):
    await windows.open()
    desk.close()
    with pytest.raises(Unknown):
        await windows.find({"terminal"})
    assert await Windows(None).find({"terminal"}) is None


# --- which monitor the active window is on ---


async def test_knows_the_monitor_of_the_active_window(desk, windows):
    desk.outputs = [10, 11]
    desk.browser.output = 11
    await windows.open()
    desk.focus(desk.terminal)
    assert await windows.is_on("HDMI-A-1") and not await windows.is_on("eDP-1")
    desk.focus(desk.browser)
    assert await windows.is_on("eDP-1") and not await windows.is_on("HDMI-A-1")
    desk.move_window(desk.browser, 10)
    assert await windows.is_on("HDMI-A-1") and not await windows.is_on("eDP-1")


async def test_no_active_window_is_on_no_monitor(desk, windows):
    await windows.open()
    desk.focus(None)
    assert not await windows.is_on("HDMI-A-1")


async def test_a_window_on_two_monitors_is_on_neither_for_sure(desk, windows):
    desk.outputs = [10, 11]
    await windows.open()
    desk.focus(desk.terminal)
    desk._event(desk.terminal.cosmic, 4, desk._bound[11].to_bytes(4, "little"))
    assert not await windows.is_on("HDMI-A-1") and not await windows.is_on("eDP-1")


async def test_a_window_that_was_on_a_new_monitor_first(desk, windows):
    """COSMIC tells no client that had not bound the monitor yet, so it is asked anew."""
    await windows.open()
    desk.focus(desk.browser)
    desk._event(desk.browser.cosmic, 5, desk._bound[10].to_bytes(4, "little"))
    desk.outputs.append(11)
    desk.browser.output = 11
    assert await windows.is_on("eDP-1")
    assert desk.connections == 2


async def test_an_unknown_monitor_is_none(desk, windows):
    desk.browser.output = 77
    await windows.open()
    desk.focus(desk.browser)
    assert not await windows.is_on("HDMI-A-1")


async def test_nothing_is_known_without_the_protocol(tmp_path):
    assert not await Windows(None).is_on("HDMI-A-1")


async def test_skyhands_own_window_is_on_no_monitor_for_keys(desk, windows):
    await windows.open()  # it is the active one
    assert not await windows.is_on("HDMI-A-1")
    desk.focus(desk.browser)
    assert await windows.is_on("HDMI-A-1")


async def test_leave_checks_the_monitor_too(desk, windows):
    desk.outputs = [10, 11]
    await windows.open()
    desk.focus(desk.browser)
    await windows.leave("HDMI-A-1")
    with pytest.raises(OtherScreen):
        await windows.leave("eDP-1")


async def test_leave_steps_aside_before_it_asks_for_the_monitor(desk, windows):
    await windows.open()
    with pytest.raises(Moved):
        await windows.leave("HDMI-A-1")


async def test_leave_decides_focus_and_monitor_from_one_look(desk, windows, monkeypatch):
    """Skyhand's window could come back between two looks, and get the keys."""
    await windows.open()
    desk.focus(desk.browser)
    await until_active(windows, "brave-browser")
    looks, look = [], windows._look

    async def counted():
        looks.append(1)
        return await look()

    monkeypatch.setattr(windows, "_look", counted)
    await windows.leave("HDMI-A-1")
    assert len(looks) == 1


async def test_leave_looks_at_the_focus_again_after_a_new_connection(desk, windows):
    await windows.open()
    desk.focus(desk.browser)
    desk.move_window(desk.browser, 77)
    close = windows._listener.close

    def closing():
        close()
        desk.browser.states.discard(ACTIVE)
        desk.mine.states.add(ACTIVE)

    windows._listener.close = closing
    with pytest.raises(UserIsThere):
        await windows.leave("HDMI-A-1")
    windows._listener.close = close
