"""The capture client, against a compositor that exists only in the test."""

import os
import threading
import time

import pytest
from fake_compositor import MANAGER, SOURCES, XBGR, XR30, XRGB, FakeCompositor

from skyhand.wayland import CaptureError, Screen, Unsupported, socket_path


@pytest.fixture
def desk(tmp_path):
    compositor = FakeCompositor(tmp_path / "wayland")
    yield compositor
    compositor.close()


@pytest.fixture
def screen(tmp_path, desk):
    screen = Screen(tmp_path / "wayland", timeout=0.5)
    yield screen
    screen.close()


def until(true):
    deadline = time.monotonic() + 5
    while not true():
        assert time.monotonic() < deadline
        time.sleep(0.005)


def test_grabs_the_whole_output(desk, screen):
    desk.paint = lambda width, height, stride: bytes(range(256)) * (stride * height // 256)
    raw = screen.grab(lambda raw: raw._replace(data=bytes(raw.data)))
    assert (raw.width, raw.height, raw.stride, raw.layout) == (64, 32, 256, "BGRX")
    assert raw.data == bytes(range(256)) * 32
    assert screen.outputs == 1


def test_does_not_ask_for_the_pointer(desk, screen):
    screen.grab(bool)
    assert desk.options == [0]


def test_every_picture_comes_from_a_new_session(desk, screen):
    """In a session, later pictures may wait for the screen to change."""
    for _ in range(3):
        screen.grab(bool)
    assert (desk.sessions, desk.connections, len(desk.buffers)) == (3, 1, 1)
    until(lambda: desk.destroyed == 3)


def test_uses_ids_again(desk, screen):
    """The compositor keeps a table as long as the largest."""
    for _ in range(50):
        screen.grab(bool)
    assert desk.top_id < 30


@pytest.mark.parametrize(
    ("formats", "layout"), [((XR30, XBGR), "RGBX"), ((XBGR, XRGB), "BGRX"), ((0,), "BGRX")]
)
def test_takes_a_format_it_can_read(desk, screen, formats, layout):
    desk.formats = formats
    assert screen.grab(lambda raw: raw.layout) == layout


def test_no_format_it_can_read(desk, screen):
    desk.formats = [XR30]
    with pytest.raises(Unsupported):
        screen.grab(bool)


@pytest.mark.parametrize("missing", ["wl_shm", MANAGER, SOURCES])
def test_a_compositor_without_the_protocol(desk, screen, missing):
    desk.globals = {k: v for k, v in desk.globals.items() if v != missing}
    with pytest.raises(Unsupported):
        screen.grab(bool)
    assert screen.available() is False


def test_no_compositor(tmp_path):
    screen = Screen(tmp_path / "nothing")
    assert screen.available() is False
    with pytest.raises(CaptureError):
        screen.grab(bool)
    assert Screen(None).available() is False


def test_available_takes_no_picture_and_hangs_up(desk, screen):
    assert screen.available() is True
    assert desk.gone.wait(5)
    assert desk.captures == 0


def test_available_while_no_output_is_on(desk, screen):
    desk.outputs = []
    assert screen.available() is True


def test_not_available_without_a_readable_format(desk, screen):
    desk.formats = [XR30]
    assert screen.available() is False


def test_not_available_if_it_refuses(desk, screen):
    desk.refuses_sessions = True
    assert screen.available() is False


def test_passes_on_the_transform(desk, screen):
    desk.transform = 5
    assert screen.grab(lambda raw: raw.transform) == 5


def test_a_new_size_gets_a_new_buffer(desk, screen):
    screen.grab(bool)
    desk.size = (100, 50)
    assert screen.grab(lambda raw: (raw.width, raw.height)) == (100, 50)
    assert len(desk.buffers) == 2


def test_a_size_that_changes_meanwhile(desk, screen):
    def change():
        desk.size = (100, 50)
        desk.before_capture = lambda: None

    desk.before_capture = change
    assert screen.grab(lambda raw: (raw.width, raw.height)) == (100, 50)


def test_an_output_plugged_in(desk, screen):
    screen.grab(bool)
    desk.plug(20)
    screen.grab(bool)
    assert screen.outputs == 2
    assert desk.captured == [10, 10]


def test_the_output_taken_away(desk, screen):
    desk.outputs.append(11)
    screen.grab(bool)
    desk.unplug(10)
    screen.grab(bool)
    assert screen.outputs == 1
    assert desk.captured == [10, 11]


@pytest.mark.parametrize(("wanted", "captured"), [("eDP-1", 11), ("HDMI-A-1", 10), (None, 10)])
def test_grabs_the_output_wanted(desk, screen, wanted, captured):
    desk.outputs = [10, 11]
    screen.grab(bool, wanted)
    assert desk.captured == [captured]


def test_goes_from_one_output_to_the_other_and_back(desk, screen):
    desk.outputs = [10, 11]
    for wanted in ("eDP-1", "HDMI-A-1", "eDP-1"):
        screen.grab(bool, wanted)
    assert desk.captured == [11, 10, 11]
    assert desk.connections == 1


def test_never_grabs_another_output_than_the_one_wanted(desk, screen):
    desk.outputs = [10, 11]
    screen.grab(bool, "eDP-1")
    desk.unplug(11)
    with pytest.raises(CaptureError):
        screen.grab(bool, "eDP-1")
    assert desk.captured == [11]


def test_every_output_taken_away(desk, screen):
    screen.grab(bool)
    desk.unplug(10)
    with pytest.raises(CaptureError):
        screen.grab(bool)
    desk.plug(12)
    screen.grab(bool)
    assert desk.captured == [10, 12]


@pytest.mark.parametrize("answer", [0, "stopped"])
def test_tries_again_after_a_failed_copy(desk, screen, answer):
    desk.answers = [answer]
    screen.grab(bool)
    assert desk.captures == 2


def test_gives_up_after_a_few_failures(desk, screen):
    desk.answers = [0] * 20
    with pytest.raises(CaptureError):
        screen.grab(bool)
    assert desk.captures < 10


@pytest.mark.parametrize("answer", ["error", "silent"])
def test_connects_again_after_an_error_or_silence(desk, screen, answer):
    desk.answers = [answer]
    began = time.monotonic()
    with pytest.raises(CaptureError):
        screen.grab(bool)
    assert time.monotonic() - began < 2
    screen.grab(bool)
    assert desk.connections == 2


def test_end_interrupts_a_grab_and_allows_no_other(desk, screen):
    desk.answers = ["silent"]
    screen._timeout = 30
    timer = threading.Timer(0.1, screen.end)
    timer.start()
    began = time.monotonic()
    with pytest.raises(CaptureError):
        screen.grab(bool)
    assert time.monotonic() - began < 5
    with pytest.raises(CaptureError):
        screen.grab(bool)
    assert desk.connections == 1


def test_leaves_no_file_open(desk, screen):
    before = len(os.listdir("/proc/self/fd"))
    desk.answers = [None, "error"]
    screen.grab(bool)
    with pytest.raises(CaptureError):
        screen.grab(bool)
    assert desk.gone.wait(5)
    assert len(os.listdir("/proc/self/fd")) <= before


@pytest.mark.parametrize(
    ("env", "path"),
    [
        (
            {"XDG_RUNTIME_DIR": "/run/user/1", "WAYLAND_DISPLAY": "wayland-1"},
            "/run/user/1/wayland-1",
        ),
        ({"XDG_RUNTIME_DIR": "/run/user/1"}, "/run/user/1/wayland-0"),
        ({"WAYLAND_DISPLAY": "/some/socket"}, "/some/socket"),
        ({"WAYLAND_DISPLAY": "wayland-1"}, None),
    ],
)
def test_socket_path(env, path):
    found = socket_path(env)
    assert (str(found) if found else None) == path


def test_nonsense_ends_the_connection(desk, screen):
    """Whatever it is that does not parse: the next picture starts afresh."""
    screen.grab(bool)
    desk._event(desk._registry, 0, b"\1\0\0\0\xff\xff")
    time.sleep(0.05)
    with pytest.raises(CaptureError):
        screen.grab(bool)
    assert screen._wire is None
    assert screen.grab(lambda raw: raw.width) == 64
