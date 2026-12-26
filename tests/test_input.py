import asyncio
import itertools
import logging
import subprocess

import evdev
import evdev.uinput
import pytest
from evdev import ecodes
from fakes import FakeDevice, an_app, names

from skyhand import input as skyinput
from skyhand.input import KEY_NAMES, Aborted, Desktop, key_code, open_desktop, to_abs
from skyhand.safety import Guard
from skyhand.windows import HasFocus, Moved, Unknown

BLOCKED = "blocked key combination"


def names_for(*codes):
    return [name for name, code in KEY_NAMES.items() if code in codes]


CTRL = names_for(ecodes.KEY_LEFTCTRL, ecodes.KEY_RIGHTCTRL)
ALT = names_for(ecodes.KEY_LEFTALT, ecodes.KEY_RIGHTALT)
FATAL_WITH_CTRL_ALT = names_for(
    ecodes.KEY_DELETE,
    ecodes.KEY_KPDOT,
    ecodes.KEY_BACKSPACE,
    *(getattr(ecodes, f"KEY_F{n}") for n in range(1, 13)),
)
PRINT_SCREEN = names_for(ecodes.KEY_SYSRQ)


def held(events):
    """Key codes still down after replaying events."""
    down = set()
    for etype, code, value in events:
        if etype == ecodes.EV_KEY:
            (down.add if value else down.discard)(code)
    return down


def test_to_abs():
    assert (to_abs(0), to_abs(500), to_abs(1000)) == (0, 32768, 65535)


@pytest.mark.parametrize(
    "name",
    [
        "hyperspace",
        "",
        "ctrl+c",
        "ctrl c",
        "ctrl-c",
        " delete",
        "delete\n",
        "KEY_DELETE",
        "111",
        111,
        None,
        "left ctrl",
        "page_up",
        "keypaddot",
        "sysrq",
        "sysreq",
        "power",
        "sleep",
        "suspend",
        "power2",
        "f13",
    ],
)
def test_unknown_key(name):
    with pytest.raises(ValueError):
        key_code(name)


def test_key_code_ignores_case():
    assert key_code("Ctrl") == key_code("ctrl") == ecodes.KEY_LEFTCTRL


def test_dangerous_keys_have_names():
    assert CTRL and ALT and PRINT_SCREEN
    assert {key_code(n) for n in FATAL_WITH_CTRL_ALT} == {
        ecodes.KEY_DELETE,
        ecodes.KEY_KPDOT,
        ecodes.KEY_BACKSPACE,
        *(getattr(ecodes, f"KEY_F{n}") for n in range(1, 13)),
    }


def test_guard_knows_every_ctrl_alt_spelling():
    for ctrl in CTRL:
        for alt in ALT:
            for key in FATAL_WITH_CTRL_ALT:
                for spelling in (str, str.upper):
                    combo = [spelling(ctrl), spelling(alt), spelling(key)]
                    assert Guard().check_keys(combo) == BLOCKED, combo


def test_guard_knows_every_print_screen_spelling():
    for alt in ALT:
        for key in PRINT_SCREEN:
            assert Guard().check_keys([alt, key]) == BLOCKED, (alt, key)


def test_no_name_reaches_a_forbidden_code():
    forbidden = {ecodes.KEY_POWER, ecodes.KEY_POWER2, ecodes.KEY_SLEEP, ecodes.KEY_SUSPEND}
    assert not forbidden & set(KEY_NAMES.values())


async def test_move(rig):
    await rig.desktop.move(500, 1000)
    assert rig.ptr.events == [
        (ecodes.EV_ABS, ecodes.ABS_X, 32768),
        (ecodes.EV_ABS, ecodes.ABS_Y, 65535),
    ]
    assert rig.ptr.syns == 1


@pytest.mark.parametrize("x", [500, 1000])
async def test_repeated_position_still_moves(rig, x):
    # The kernel drops an unchanged ABS value, so the real mouse would win.
    await rig.desktop.move(x, x)
    rig.ptr.events.clear()
    await rig.desktop.move(x, x)
    values = [v for _, code, v in rig.ptr.events if code == ecodes.ABS_X]
    assert len(values) == 2 and values[0] != to_abs(x) and values[1] == to_abs(x)
    assert 0 <= values[0] <= 65535


def path(events):
    """Where the pointer has been, with a point for each axis event."""
    x = y = None
    points = []
    for etype, code, value in events:
        if etype == ecodes.EV_ABS:
            x, y = (value, y) if code == ecodes.ABS_X else (x, value)
            points.append((x, y))
    return points


GLIDES = {
    "move": lambda d, abort: d.move(900, 700, abort=abort),
    "click": lambda d, abort: d.click(900, 700, abort=abort),
    "scroll": lambda d, abort: d.scroll(900, 700, 1, abort=abort),
    "drag": lambda d, abort: d.drag(900, 700, 910, 710, abort=abort),
}


async def placed(rig, x=100, y=200):
    await rig.desktop.move(x, y)
    rig.log.clear()
    rig.ptr.events.clear()
    rig.sleeps.clear()


@pytest.mark.parametrize("action", GLIDES)
async def test_the_pointer_travels_to_its_target(rig, action):
    await placed(rig)
    await GLIDES[action](rig.desktop, lambda: False)
    before = []
    for event in rig.log:
        if event[0] != ecodes.EV_ABS:
            break
        before.append(event)
    points = path(before)[1::2]
    assert len(points) > 20
    assert points[-1] == (to_abs(900), to_abs(700))
    for axis in (0, 1):
        assert [p[axis] for p in points] == sorted(p[axis] for p in points)
    steps = [b[0] - a[0] for a, b in itertools.pairwise(points)]
    assert max(steps) < 65535 * 0.8 / 10  # no jump
    middle = steps[len(steps) // 2]
    assert steps[0] < middle / 2 and steps[-1] < middle / 2  # it speeds up and slows down


async def test_a_longer_way_takes_a_little_longer(rig):
    seconds = []
    for x in (110, 500, 1000):
        await placed(rig, 100, 100)
        await rig.desktop.move(x, 100 if x < 1000 else 1000)
        seconds.append(sum(rig.sleeps[:-1]))
    assert seconds == sorted(seconds)
    assert 0.24 <= seconds[0] < seconds[-1] <= 0.35


@pytest.mark.parametrize("action", GLIDES)
async def test_stop_ends_the_glide_where_it_is(rig, action):
    await placed(rig)
    with pytest.raises(Aborted):
        await GLIDES[action](rig.desktop, lambda: len(rig.sleeps) >= 10)
    assert len(rig.sleeps) == 10
    assert {etype for etype, _, _ in rig.log} == {ecodes.EV_ABS}
    stopped = path(rig.ptr.events)[-1]
    assert stopped[0] < to_abs(900)
    rig.ptr.events.clear()
    await rig.desktop.move(900, 700)  # goes on from there
    assert 0 <= path(rig.ptr.events)[1][0] - stopped[0] < 2000


async def test_stop_just_before_the_click(rig):
    await placed(rig)
    target = to_abs(900), to_abs(700)
    with pytest.raises(Aborted):
        await rig.desktop.click(900, 700, abort=lambda: rig.desktop._position == target)
    assert path(rig.ptr.events)[-1] == target
    assert {etype for etype, _, _ in rig.log} == {ecodes.EV_ABS}


async def test_click_order(rig):
    await rig.desktop.click(500, 500)
    assert names(rig.ptr.events) == ["ABS_X", "ABS_Y", "BTN_LEFT:1", "BTN_LEFT:0"]


async def test_no_wait_once_the_last_input_is_out(rig):
    """What the screen needs after that is the settle's, see tools.py."""
    await placed(rig, 500, 500)
    waits = []
    for act, args in (("click", ()), ("scroll", (3,))):
        rig.sleeps.clear()
        rig.log.clear()
        rig.hook = lambda: waits.append(len(rig.log))
        await getattr(rig.desktop, act)(500, 500, *args)
        assert waits[-1] < len(rig.log)


async def test_a_long_scroll_is_quick(rig):
    await placed(rig, 500, 500)
    await rig.desktop.scroll(500, 500, 10)
    assert len(rig.wheel.events) == 10
    assert sum(rig.sleeps) < 0.25


@pytest.mark.parametrize("button", ["right", "middle"])
async def test_other_buttons(rig, button):
    await rig.desktop.click(1, 1, button=button)
    code = getattr(ecodes, f"BTN_{button.upper()}")
    assert [(c, v) for t, c, v in rig.ptr.events if t == ecodes.EV_KEY] == [(code, 1), (code, 0)]


async def test_double_click(rig):
    await rig.desktop.click(500, 500, count=2)
    assert names(rig.ptr.events)[2:] == ["BTN_LEFT:1", "BTN_LEFT:0"] * 2


async def test_drag(rig):
    await rig.desktop.drag(0, 0, 1000, 500)
    xs = [v for _, code, v in rig.ptr.events if code == ecodes.ABS_X]
    assert len(xs) == 21 and xs == sorted(xs) and xs[-1] == 65535
    events = names(rig.ptr.events)
    assert events[2] == "BTN_LEFT:1" and events[-1] == "BTN_LEFT:0"


@pytest.mark.parametrize("dy,step", [(3, -1), (-2, 1)])
async def test_scroll_uses_the_wheel_device(rig, dy, step):
    await rig.desktop.scroll(500, 500, dy)
    assert names(rig.ptr.events) == ["ABS_X", "ABS_Y"]
    assert rig.wheel.events == [(ecodes.EV_REL, ecodes.REL_WHEEL, step)] * abs(dy)


async def test_wheel_defaults_to_pointer():
    async def no_sleep(_):
        pass

    ptr = FakeDevice()
    d = Desktop(ptr, FakeDevice(), None, sleep=no_sleep)
    await d.scroll(1, 1, 1)
    assert names(ptr.events)[-1] == "REL_WHEEL"
    d.close()
    assert ptr.closed == 1


async def test_type_text_pastes(rig):
    await rig.desktop.type_text("xin chào")
    assert rig.clip == ["xin chào"]
    assert names(rig.kbd.events) == ["KEY_LEFTCTRL:1", "KEY_V:1", "KEY_V:0", "KEY_LEFTCTRL:0"]


class FakeKeeper:
    """Notes what had been sent when it was told whether the paste goes out."""

    def __init__(self, rig):
        self.rig, self.told, self.closed = rig, [], 0

    def pasting(self, sent):
        self.told.append((sent, names(self.rig.kbd.events)))

    def close(self):
        self.closed += 1


async def test_the_clipboard_hears_of_the_paste_right_before_the_keys(rig):
    keeper = rig.desktop.keeper = FakeKeeper(rig)
    await rig.desktop.type_text("x")
    assert keeper.told == [(True, [])]
    await rig.desktop.press(["ctrl", "v"])
    assert len(keeper.told) == 1
    rig.desktop.close()
    assert keeper.closed == 1


@pytest.mark.parametrize("why", ["stop", "skyhand has the focus", "cancelled"])
async def test_the_clipboard_hears_that_no_paste_comes(rig, why):
    keeper = rig.desktop.keeper = FakeKeeper(rig)

    def hook():
        if why == "cancelled":
            raise asyncio.CancelledError
        rig.windows.has_focus = rig.windows.stuck = why != "stop"

    rig.hook = hook
    with pytest.raises((Aborted, HasFocus, asyncio.CancelledError)):
        await rig.desktop.type_text("x", abort=lambda: why == "stop" and bool(rig.clip))
    assert keeper.told == [(False, [])] and rig.kbd.events == []


async def test_a_paste_cut_short_after_the_keys_may_still_land(rig):
    keeper = rig.desktop.keeper = FakeKeeper(rig)
    with pytest.raises(Aborted):
        await rig.desktop.type_text("x", abort=lambda: bool(rig.kbd.events))
    assert keeper.told == [(True, [])]


@pytest.mark.parametrize(("method", "value"), [("type_text", "fb.com"), ("press", ["enter"])])
async def test_never_sends_keys_to_skyhand(rig, method, value):
    rig.windows.in_sight = rig.windows.has_focus = rig.windows.stuck = True
    with pytest.raises(HasFocus, match="Skyhand's own window has the focus"):
        await getattr(rig.desktop, method)(value)
    assert rig.log == [] and rig.clip == []


@pytest.mark.parametrize(("method", "value"), [("type_text", "fb.com"), ("press", ["enter"])])
async def test_hands_the_focus_over_and_sends_no_keys_this_time(rig, method, value):
    """The model has not seen the window that they would go to."""
    rig.windows.in_sight = rig.windows.has_focus = True
    with pytest.raises(Moved):
        await getattr(rig.desktop, method)(value)
    assert rig.windows.asked == ["leave", "aside"] and not rig.log and not rig.clip
    await getattr(rig.desktop, method)(value)
    assert rig.log


async def test_looks_again_after_the_clipboard(rig):
    """Copying takes a while, in which skyhand may have got the focus."""

    async def copy(_):
        rig.windows.has_focus = rig.windows.stuck = True

    rig.desktop.clipboard = copy
    with pytest.raises(HasFocus):
        await rig.desktop.type_text("fb.com")
    assert rig.log == []


async def test_stop_while_handing_the_focus_over(rig):
    rig.windows.in_sight = rig.windows.has_focus = True
    with pytest.raises((Aborted, Moved)):
        await rig.desktop.press(["enter"], abort=lambda: "aside" in rig.windows.asked)
    assert rig.log == []


@pytest.mark.parametrize("keys", [["x", "alt"], ["a", "ctrl"], ["shift", "x", "rightctrl"]])
async def test_modifiers_go_down_first_in_whatever_order_they_are_named(rig, keys):
    """Else the letter would be typed on its own, which is not what was checked."""
    await rig.desktop.press(keys)
    down = [name for name in names(rig.log) if name.endswith(":1")]
    letter = next(name for name in down if len(name) == len("KEY_X:1"))
    assert down[-1] == letter and len(down) == len(keys)


async def test_press_releases_in_reverse(rig):
    await rig.desktop.press(["ctrl", "shift", "v"])
    assert names(rig.kbd.events) == [
        "KEY_LEFTCTRL:1",
        "KEY_LEFTSHIFT:1",
        "KEY_V:1",
        "KEY_V:0",
        "KEY_LEFTSHIFT:0",
        "KEY_LEFTCTRL:0",
    ]


async def test_press_unknown_key_emits_nothing(rig):
    with pytest.raises(ValueError):
        await rig.desktop.press(["ctrl", "hyperspace"])
    assert rig.kbd.events == []


ACTIONS = {
    "move": lambda d, abort: d.move(1, 1, abort=abort),
    "click": lambda d, abort: d.click(1, 1, count=2, abort=abort),
    "drag": lambda d, abort: d.drag(1, 1, 900, 900, abort=abort),
    "scroll": lambda d, abort: d.scroll(1, 1, 5, abort=abort),
    "type_text": lambda d, abort: d.type_text("hi", abort=abort),
    "press": lambda d, abort: d.press(["ctrl", "shift", "a"], abort=abort),
}


@pytest.mark.parametrize("action", ACTIONS)
async def test_abort_before_start_emits_nothing(rig, action):
    with pytest.raises(Aborted):
        await ACTIONS[action](rig.desktop, lambda: True)
    assert rig.log == [] and rig.clip == []


@pytest.mark.parametrize("error", [Aborted, asyncio.CancelledError])
@pytest.mark.parametrize("action", ACTIONS)
async def test_every_interruption_leaves_nothing_held(rig, action, error):
    await ACTIONS[action](rig.desktop, lambda: False)
    total = len(rig.sleeps)
    for stop_at in range(1, total + 1):
        rig.log.clear()
        rig.sleeps.clear()

        def hook(stop_at=stop_at):
            if len(rig.sleeps) == stop_at and error is asyncio.CancelledError:
                raise error

        rig.hook = hook
        abort = lambda stop_at=stop_at: error is Aborted and len(rig.sleeps) >= stop_at
        with pytest.raises(error):
            await ACTIONS[action](rig.desktop, abort)
        assert not held(rig.log), stop_at
        assert len(rig.sleeps) == stop_at


async def test_release_on_cancel(rig):
    def hook():
        if "BTN_LEFT:1" in names(rig.ptr.events):
            raise asyncio.CancelledError

    rig.hook = hook
    with pytest.raises(asyncio.CancelledError):
        await rig.desktop.click(1, 1)
    assert names(rig.ptr.events)[-1] == "BTN_LEFT:0"


async def test_failed_write_still_releases_the_rest(rig):
    real = rig.kbd.write

    def write(etype, code, value):
        real(etype, code, value)
        if code == ecodes.KEY_A:
            raise OSError("device gone")

    rig.kbd.write = write
    with pytest.raises(OSError):
        await rig.desktop.press(["ctrl", "a"])
    assert (ecodes.EV_KEY, ecodes.KEY_LEFTCTRL, 0) in rig.kbd.events


def test_failed_release_is_logged_by_type_only(rig, caplog):
    caplog.set_level(logging.DEBUG)
    rig.desktop._down(rig.kbd, ecodes.KEY_A)
    rig.desktop._down(rig.ptr, ecodes.BTN_LEFT)

    def broken(*_):
        raise OSError("secretdetail")

    rig.ptr.write = broken
    rig.desktop.release_all()
    assert names(rig.kbd.events)[-1] == "KEY_A:0"
    (record,) = caplog.records
    assert record.levelno == logging.WARNING and "OSError" in record.getMessage()
    assert "secretdetail" not in caplog.text


async def test_concurrent_actions_do_not_combine_keys(rig):
    async def yielding(_):
        await asyncio.sleep(0)

    rig.desktop.sleep = yielding
    await asyncio.gather(rig.desktop.press(["ctrl", "alt"]), rig.desktop.press(["delete"]))
    assert names(rig.kbd.events) == [
        "KEY_LEFTCTRL:1",
        "KEY_LEFTALT:1",
        "KEY_LEFTALT:0",
        "KEY_LEFTCTRL:0",
        "KEY_DELETE:1",
        "KEY_DELETE:0",
    ]


async def test_cancelling_a_queued_action_keeps_the_running_one_held(rig):
    gate = asyncio.Event()

    async def wait(_):
        await gate.wait()

    rig.desktop.sleep = wait
    running = asyncio.create_task(rig.desktop.press(["a"]))
    queued = asyncio.create_task(rig.desktop.press(["b"]))
    await asyncio.sleep(0)
    queued.cancel()
    await asyncio.sleep(0)
    assert names(rig.kbd.events) == ["KEY_A:1"]
    gate.set()
    await running
    assert names(rig.kbd.events) == ["KEY_A:1", "KEY_A:0"]


def test_release_all_and_close(rig):
    rig.desktop._down(rig.kbd, ecodes.KEY_A)
    rig.desktop.close()
    assert names(rig.kbd.events) == ["KEY_A:1", "KEY_A:0"]
    assert rig.ptr.closed == rig.kbd.closed == rig.wheel.closed == 1


def test_open_desktop(monkeypatch):
    made = []

    class FakeUInput(FakeDevice):
        def __init__(self, capabilities, name):
            super().__init__()
            self.capabilities, self.name = capabilities, name
            made.append(self)

    waits = []
    monkeypatch.setattr(skyinput, "_VirtualDevice", FakeUInput)
    monkeypatch.setattr(skyinput.time, "sleep", waits.append)
    open_desktop().close()
    pointer, keyboard, wheel = made
    assert pointer.name == "skyhand-pointer"
    assert pointer.capabilities[ecodes.EV_KEY] == [
        ecodes.BTN_LEFT,
        ecodes.BTN_RIGHT,
        ecodes.BTN_MIDDLE,
    ]
    absinfo = evdev.AbsInfo(0, 0, 65535, 0, 0, 0)
    assert pointer.capabilities[ecodes.EV_ABS] == [(ecodes.ABS_X, absinfo), (ecodes.ABS_Y, absinfo)]
    assert wheel.capabilities == {
        ecodes.EV_REL: [ecodes.REL_X, ecodes.REL_Y, ecodes.REL_WHEEL],
        ecodes.EV_KEY: [ecodes.BTN_LEFT],
    }
    assert set(keyboard.capabilities[ecodes.EV_KEY]) == set(KEY_NAMES.values())
    assert waits == [0.5]


def test_open_desktop_closes_devices_on_failure(monkeypatch):
    made = []

    class FailsSecond(FakeDevice):
        def __init__(self, capabilities, name):
            super().__init__()
            if made:
                raise OSError("no uinput")
            made.append(self)

    monkeypatch.setattr(skyinput, "_VirtualDevice", FailsSecond)
    with pytest.raises(OSError):
        open_desktop()
    assert made[0].closed == 1


class FakeProcess:
    def __init__(self, returncode=0, hang=False):
        self.returncode, self.hang = returncode, hang
        self.stdin = None
        self.killed = False

    async def communicate(self, data):
        self.stdin = data
        if self.hang:
            await asyncio.Event().wait()
        return None, None

    def kill(self):
        self.killed = True


def fake_exec(monkeypatch, process):
    calls = []

    async def create(*argv, **kwargs):
        calls.append((argv, kwargs))
        return process

    monkeypatch.setattr(asyncio, "create_subprocess_exec", create)
    return calls


async def test_wl_copy_takes_text_on_stdin(monkeypatch):
    process = FakeProcess()
    calls = fake_exec(monkeypatch, process)
    await skyinput._wl_copy("--secret chào")
    ((argv, kwargs),) = calls
    assert argv == ("wl-copy", "--type", "text/plain;charset=utf-8")
    assert process.stdin == "--secret chào".encode()
    # wl-copy stays alive to serve the clipboard; a pipe would never close.
    assert kwargs["stdout"] == kwargs["stderr"] == asyncio.subprocess.DEVNULL


async def test_wl_copy_missing(monkeypatch):
    async def create(*argv, **kwargs):
        raise FileNotFoundError

    monkeypatch.setattr(asyncio, "create_subprocess_exec", create)
    with pytest.raises(RuntimeError, match="^wl-copy not found: sudo apt install wl-clipboard$"):
        await skyinput._wl_copy("x")


async def test_wl_copy_failure(monkeypatch):
    fake_exec(monkeypatch, FakeProcess(returncode=1))
    with pytest.raises(RuntimeError, match="wl-copy failed"):
        await skyinput._wl_copy("x")


async def test_wl_copy_is_killed_on_cancel(monkeypatch):
    process = FakeProcess(hang=True)
    fake_exec(monkeypatch, process)
    task = asyncio.create_task(skyinput._wl_copy("x"))
    await asyncio.sleep(0)
    await asyncio.sleep(0)
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert process.killed


@pytest.mark.parametrize("problem", [None, "missing", "slow", "status"])
def test_wl_copy_at_exit(monkeypatch, caplog, problem):
    ran = []

    def run(argv, **options):
        ran.append((argv, options))
        if problem == "missing":
            raise FileNotFoundError("secret")
        if problem == "slow":
            raise subprocess.TimeoutExpired(argv, 2, output=b"secret")
        if problem:
            raise subprocess.CalledProcessError(1, argv, output=b"secret")

    monkeypatch.setattr(subprocess, "run", run)
    skyinput._wl_copy_at_exit("secret")
    ((argv, options),) = ran
    assert "secret" not in argv and options["input"] == b"secret" and options["timeout"]
    assert ("not given back" in caplog.text) is bool(problem) and "secret" not in caplog.text


async def test_release_all_during_an_action(rig):
    rig.hook = rig.desktop.release_all
    await rig.desktop.press(["ctrl", "a"])
    await rig.desktop.click(1, 1)
    assert not held(rig.log)


def test_uinput_never_looks_for_its_event_node(monkeypatch):
    """That node is not readable, and evdev retries it for 2 s per device."""
    calls = []

    class Kernel:  # evdev's C module
        __file__ = evdev.uinput._uinput.__file__
        maxnamelen = 80

        def __getattr__(self, name):
            def call(*args):
                calls.append((name, *args))
                return {"open": 99, "get_sysname": "input99"}.get(name)

            return call

    monkeypatch.setattr(evdev.uinput, "_uinput", Kernel())
    monkeypatch.setattr(evdev.UInput, "_verify", lambda self: None)
    monkeypatch.setattr(evdev.uinput.time, "sleep", pytest.fail)
    monkeypatch.setattr(evdev.uinput, "InputDevice", pytest.fail)
    device = skyinput._VirtualDevice({ecodes.EV_KEY: [ecodes.KEY_A]}, name="skyhand-test")
    assert device.device is None
    assert "create" in [name for name, *_ in calls]
    assert "get_sysname" not in [name for name, *_ in calls]
    device.close()
    device.close()
    assert [call for call in calls if call[0] == "close"] == [("close", 99)]


async def test_fresh_device_can_move_to_the_origin(monkeypatch):
    class FakeUInput(FakeDevice):
        def __init__(self, capabilities, name):
            super().__init__()

    async def no_sleep(_):
        pass

    monkeypatch.setattr(skyinput, "_VirtualDevice", FakeUInput)
    monkeypatch.setattr(skyinput.time, "sleep", lambda _: None)
    desktop = open_desktop()
    desktop.sleep = no_sleep
    await desktop.move(0, 0)
    # The kernel takes its axes to be at zero, and drops what does not change them.
    xs = [v for _, code, v in desktop.pointer.events if code == ecodes.ABS_X]
    assert xs[-1] == 0 and xs[-2] != 0


async def test_the_first_glide_starts_from_the_middle(monkeypatch):
    """Not from the corner, where a new device's axes are but the pointer hardly is."""

    class FakeUInput(FakeDevice):
        def __init__(self, capabilities, name):
            super().__init__()

    async def no_sleep(_):
        pass

    monkeypatch.setattr(skyinput, "_VirtualDevice", FakeUInput)
    monkeypatch.setattr(skyinput.time, "sleep", lambda _: None)
    desktop = open_desktop()
    desktop.sleep = no_sleep
    await desktop.move(1000, 500)
    points = path(desktop.pointer.events)
    assert abs(points[0][0] - 32768) < 1000
    assert points[-1] == (65535, 32768)


async def test_an_open_application_is_only_switched_to(rig):
    window = rig.windows.apps["org.example.notes"] = object()
    assert await rig.desktop.open_app(an_app()) == {"window": "active"}
    assert rig.windows.under is window and rig.launched == []
    rig.windows.obeys = False
    assert await rig.desktop.open_app(an_app()) == {"window": "open"}


async def test_a_started_application_whose_window_never_comes_is_not_called_open(rig):
    assert await rig.desktop.open_app(an_app()) == {"window": "not seen"}
    assert len(rig.launched) == 1 and 7 < sum(rig.sleeps) < 9


async def test_a_late_window_is_brought_up(rig):
    def hook():
        if len(rig.sleeps) == 5:
            rig.windows.apps["org.example.notes"] = object()

    rig.hook = hook
    assert await rig.desktop.open_app(an_app()) == {"window": "active"}
    assert len(rig.sleeps) == 5


async def test_a_late_window_does_not_push_away_the_users(rig):
    """They have gone to skyhand's window while the application was starting."""

    def hook():
        rig.windows.taken = True
        rig.windows.apps["org.example.notes"] = object()

    rig.hook = hook
    assert await rig.desktop.open_app(an_app()) == {"window": "open"}
    assert "activate" not in rig.windows.asked


async def test_nothing_is_started_if_the_desktop_does_not_answer(rig):
    """It might be open already."""
    rig.windows.known = False
    with pytest.raises(Unknown):
        await rig.desktop.open_app(an_app())
    assert rig.launched == []


async def test_nothing_is_opened_after_stop(rig):
    rig.windows.apps["org.example.notes"] = object()
    for app in (an_app(), an_app("Other")):
        answers = iter((False, True))  # STOP while looking for the window
        with pytest.raises(Aborted):
            await rig.desktop.open_app(app, abort=lambda answers=answers: next(answers))
    assert rig.launched == [] and "activate" not in rig.windows.asked


async def test_a_desktop_without_a_launcher_starts_nothing():
    desktop = Desktop(FakeDevice(), FakeDevice(), None)
    with pytest.raises(RuntimeError, match="cannot be started here"):
        await desktop.open_app(an_app())
