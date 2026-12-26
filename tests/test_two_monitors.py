"""Input on one of two monitors: the real clients, against a compositor and devices that exist
only in the test and move its pointer as cosmic-comp does."""

import asyncio
from contextlib import suppress

import pytest
from evdev import ecodes
from fake_compositor import ACTIVE, FakeCompositor, FakeOutput, FakeWindow
from fakes import FakeDevice

from skyhand.input import Aborted, Desktop
from skyhand.monitors import Monitors, OffScreen
from skyhand.windows import OtherScreen, Windows

TOP, BOTTOM = 10, 11


class SeatDevice(FakeDevice):
    """Moves the compositor's pointer when a frame of events ends."""

    def __init__(self, seat):
        super().__init__(seat.log)
        self.seat = seat
        self.at = {ecodes.ABS_X: 0, ecodes.ABS_Y: 0}
        self.frame = []

    def write(self, etype, code, value):
        super().write(etype, code, value)
        self.frame.append((etype, code, value))

    def syn(self):
        super().syn()
        desk, frame, self.frame = self.seat.desk, self.frame, []
        moves = {code: value for etype, code, value in frame if etype == ecodes.EV_ABS}
        if any(self.at[code] != value for code, value in moves.items()):
            self.at |= moves
            desk.point(self.at[ecodes.ABS_X] / 65536, self.at[ecodes.ABS_Y] / 65536)
        for etype, code, value in frame:
            if etype == ecodes.EV_REL and code in (ecodes.REL_X, ecodes.REL_Y):
                way = value * self.seat.speed
                desk.push(*((way, 0) if code == ecodes.REL_X else (0, way)))
            elif etype == ecodes.EV_REL:
                self.seat.scrolled.append(desk.active)
            elif etype == ecodes.EV_KEY and code in (ecodes.BTN_LEFT, ecodes.BTN_RIGHT):
                output = desk.places[desk.active]
                across = round((desk.pointer[0] - output.x) / output.width * 1000)
                down = round((desk.pointer[1] - output.y) / output.height * 1000)
                (self.seat.pressed if value else self.seat.released).append(
                    (desk.active, across, down)
                )


class Seat:
    def __init__(self, desk, path, apps_path):
        self.desk, self.log, self.speed = desk, [], 1.0
        self.pressed, self.released, self.scrolled, self.copied = [], [], [], []
        self.monitors, self.windows = Monitors(path), Windows(apps_path, patience=0.3)
        self.pointer, self.wheel = SeatDevice(self), SeatDevice(self)
        self.keyboard = FakeDevice()
        self.hook = lambda: None
        self.desktop = Desktop(
            self.pointer,
            self.keyboard,
            self.copy,
            sleep=self.sleep,
            wheel=self.wheel,
            windows=self.windows,
            monitors=self.monitors,
        )

    async def copy(self, text):
        self.copied.append(text)

    async def sleep(self, _seconds):
        self.hook()

    async def begin(self):
        await self.windows.open()
        await self.monitors.open()
        await self.monitors.follow()

    def pushes(self):
        return [event for event in self.log if event[:2] == (ecodes.EV_REL, ecodes.REL_Y)]


@pytest.fixture
def desk(tmp_path):
    compositor = FakeCompositor(tmp_path / "wayland", outputs=2)
    yield compositor
    compositor.close()


@pytest.fixture
def apps(tmp_path):
    """The same desktop for the client that knows the windows: a fake one serves one client."""
    compositor = FakeCompositor(tmp_path / "wayland-apps", outputs=2)
    compositor.above = FakeWindow("terminal", "~", {ACTIVE}, output=TOP)
    compositor.below = FakeWindow("editor", "notes", output=BOTTOM)
    compositor.windows = [compositor.below, compositor.above]
    yield compositor
    compositor.close()


@pytest.fixture
async def seat(tmp_path, desk, apps):
    seat = Seat(desk, tmp_path / "wayland", tmp_path / "wayland-apps")
    yield seat
    seat.monitors.close()
    seat.windows.close()


async def test_a_click_where_the_pointer_already_is_needs_no_steps(seat):
    await seat.begin()
    await seat.desktop.click(500, 500)
    assert seat.pressed == seat.released == [(TOP, 500, 500)]
    assert seat.pushes() == []


@pytest.mark.parametrize("speed", [0.3, 1.0, 5.0])  # as libinput slows or speeds it up
@pytest.mark.parametrize("start", [(3, 3), (1825, 3), (900, 500), (3, 1020), (1825, 1020)])
async def test_a_click_on_the_other_monitor(desk, seat, start, speed):
    await seat.begin()
    desk.pointer, seat.speed = start, speed
    await seat.desktop.switch_screen("bottom")
    assert desk.active == BOTTOM and seat.pressed == []
    await seat.desktop.click(250, 750)
    assert seat.pressed == [(BOTTOM, 250, 750)]
    await seat.desktop.switch_screen("top")
    await seat.desktop.click(250, 750)
    assert seat.pressed[1:] == [(TOP, 250, 750)]


@pytest.mark.parametrize(
    "place",
    [
        FakeOutput("eDP-1", 1829, 0),
        FakeOutput("eDP-1", -1280, 700, 1280, 720, (1280, 720)),  # lower, and it shares a part
        FakeOutput("eDP-1", 600, -1440, 2560, 1440, (3840, 2160)),
    ],
)
async def test_beside_above_and_of_another_size(desk, seat, place):
    desk.places[BOTTOM] = place
    await seat.begin()
    for word in (seat.monitors.places["eDP-1"], seat.monitors.places["HDMI-A-1"]):
        await seat.desktop.switch_screen(word)
        await seat.desktop.click(500, 250)
    assert seat.pressed == [(BOTTOM, 500, 250), (TOP, 500, 250)]


async def test_the_way_over_a_third_monitor(desk, seat):
    desk.outputs.append(12)
    desk.places[12] = FakeOutput("DP-1", 1829, 0)
    desk.push(0, 800)
    await seat.begin()
    assert seat.monitors.current == "eDP-1"
    await seat.desktop.switch_screen(seat.monitors.places["DP-1"])
    await seat.desktop.click(500, 500)
    assert seat.pressed == [(12, 500, 500)]


async def test_a_pointer_that_the_user_took_away_is_brought_back(desk, seat):
    await seat.begin()
    desk.push(0, 800)
    assert desk.active == BOTTOM
    await seat.desktop.click(500, 500)
    assert seat.pressed == [(TOP, 500, 500)]


async def test_a_pointer_on_the_edge_belongs_to_no_monitor_and_is_fetched(desk, seat):
    await seat.begin()
    desk.pointer = (900, 1028.4)
    await seat.desktop.click(500, 500)
    assert seat.pressed == [(TOP, 500, 500)]


@pytest.mark.parametrize("point", [(0, 0), (1000, 1000), (0, 1000), (1000, 0)])
async def test_corners_can_be_clicked(seat, point):
    await seat.begin()
    await seat.desktop.click(*point)
    ((where, x, y),) = seat.pressed
    assert where == TOP
    assert abs(x - point[0]) <= 3 and abs(y - point[1]) <= 3


async def test_nothing_is_pressed_if_the_steps_do_not_cross(desk, seat):
    await seat.begin()
    desk.push = lambda dx, dy: None
    with pytest.raises(OffScreen):
        await seat.desktop.switch_screen("bottom")
    assert seat.monitors.place == "top"  # which is still the one that is seen
    desk.point(0.5, 0.5)
    desk.active, desk.pointer = BOTTOM, (900, 1500)
    for act in (
        seat.desktop.click(500, 500),
        seat.desktop.drag(1, 1, 500, 500),
        seat.desktop.scroll(500, 500, 3),
    ):
        with pytest.raises(OffScreen):
            await act
    assert (seat.pressed, seat.scrolled) == ([], [])


async def test_nothing_is_pressed_if_the_pointer_goes_away_on_the_way(desk, seat):
    await seat.begin()
    await seat.desktop.move(10, 10)
    glides = 0

    def hook():
        nonlocal glides
        glides += 1
        if glides == 5:
            desk.push(0, 1200)

    seat.hook = hook
    with pytest.raises(OffScreen):
        await seat.desktop.click(500, 500)
    assert seat.pressed == []


async def test_the_second_press_of_a_double_click_is_checked_too(desk, seat):
    await seat.begin()

    def hook():
        if seat.released and desk.active == TOP:
            desk.push(0, 1200)

    seat.hook = hook
    with pytest.raises(RuntimeError, match="only the first"):
        await seat.desktop.click(500, 500, count=2)
    assert len(seat.pressed) == 1


async def test_a_drag_that_leaves_the_monitor_is_let_go_and_told(desk, seat):
    await seat.begin()

    def hook():
        if seat.pressed and desk.active == TOP:
            desk.push(0, 1200)

    seat.hook = hook
    with pytest.raises(RuntimeError, match="left the screen"):
        await seat.desktop.drag(100, 100, 500, 500)
    assert len(seat.pressed) == len(seat.released) == 1


@pytest.mark.parametrize("lost", ["protocol", "silent"])
async def test_nothing_is_pressed_if_the_compositor_no_longer_tells(desk, seat, lost, monkeypatch):
    await seat.begin()
    if lost == "silent":
        monkeypatch.setattr("skyhand.windows._ANSWER", 0.05)
        desk.busy.set()
    else:
        desk.refuses_registry = True
        desk.hang_up()
        await asyncio.sleep(0.05)
    try:
        with pytest.raises(OffScreen):
            await seat.desktop.click(500, 500)
        assert seat.pressed == []
    finally:
        desk.busy.clear()


async def test_stop_ends_the_steps(desk, seat):
    await seat.begin()
    desk.push = lambda dx, dy: None
    with pytest.raises(Aborted):
        await seat.desktop.switch_screen("bottom", abort=lambda: len(seat.pushes()) >= 3)
    assert len(seat.pushes()) == 3
    assert seat.monitors.place == "top"


async def test_a_monitor_unplugged_during_an_action(desk, seat):
    await seat.begin()

    def hook():
        with suppress(ValueError):
            desk.unplug(BOTTOM)

    seat.hook = hook
    with pytest.raises(OffScreen):
        await seat.desktop.click(500, 500)
    assert seat.pressed == []


async def test_no_such_screen(seat):
    await seat.begin()
    with pytest.raises(ValueError, match="top, bottom"):
        await seat.desktop.switch_screen("left")
    assert seat.log == []


async def test_keys_go_to_a_window_on_the_monitor(apps, seat):
    await seat.begin()
    await seat.desktop.press(["a"])
    await seat.desktop.type_text("hello")
    assert seat.keyboard.events and seat.copied == ["hello"]


@pytest.mark.parametrize("active", ["on the other", "none", "unknown"])
async def test_no_keys_for_a_window_elsewhere(apps, seat, active):
    await seat.begin()
    if active == "on the other":
        apps.focus(apps.below)
    elif active == "none":
        apps.focus(None)
    else:
        apps.move_window(apps.above, 77)
    for act in (seat.desktop.press(["a"]), seat.desktop.type_text("hello")):
        with pytest.raises(OtherScreen):
            await act
    assert (seat.keyboard.events, seat.copied) == ([], [])


async def test_keys_stop_when_the_window_is_moved_away_after_the_copy(apps, seat):
    await seat.begin()
    seat.hook = lambda: apps.focus(apps.below) if ACTIVE in apps.above.states else None
    with pytest.raises(OtherScreen) as refusal:
        await seat.desktop.type_text("hello")
    assert refusal.value.copied and seat.keyboard.events == []


async def test_nothing_comes_between_leaving_our_window_and_the_last_check(seat):
    """Any wait there would let skyhand's window get the focus back, and then the keys."""
    await seat.begin()
    order, windows = [], seat.windows

    def note(name):
        real = getattr(windows, name)

        def noting(*args):
            order.append(name)
            return real(*args)

        setattr(windows, name, noting)

    for name in ("leave", "is_on", "_look"):
        note(name)

    async def check():
        order.append("check")

    await seat.desktop.press(["a"], check=check)
    assert order == ["leave", "_look", "check"]


async def test_one_monitor_is_as_before(desk, apps, seat):
    desk.outputs = apps.outputs = [TOP]
    await seat.begin()
    apps.focus(None)
    before = desk.sessions, desk.top_id
    await seat.desktop.click(1000, 1000)
    await seat.desktop.press(["a"])
    assert seat.keyboard.events
    xs = [v for t, c, v in seat.pointer.events if (t, c) == (ecodes.EV_ABS, ecodes.ABS_X)]
    assert xs[-1] == 65535  # up to the very edge
    assert (desk.sessions, desk.top_id) == before
    assert seat.pushes() == []
