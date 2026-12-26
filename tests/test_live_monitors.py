"""Scripted live sessions on two monitors: what is seen, asked and sent on which one."""

import asyncio
import base64
from pathlib import Path

import pytest
import test_live
from evdev import ecodes
from fakes import FakeMonitors
from google.genai import types
from test_live import (
    OPEN,
    FakeSession,
    Window,
    calls,
    click,
    pictures,
    screen,
    until,
)

from skyhand import live, protocol
from skyhand.live import build_config
from skyhand.monitors import OffScreen
from skyhand.tools import DECLARATIONS
from skyhand.windows import OtherScreen

bench = test_live.bench  # the fixture
KEY = ("k", "press_keys", {"keys": ["a"]})
TEXT = ("t", "type_text", {"text": "hello"})


def switch(i, to="bottom"):
    return (i, "switch_screen", {"screen": to})


def tools(config):
    return {t.name: t for t in config.tools[0].function_declarations}


def presses(rig):
    return [code for etype, code, value in rig.log if etype == ecodes.EV_KEY and value == 1]


@pytest.fixture
def desk(bench, rig):
    """Make a bench whose server takes the pictures, of one of two monitors."""
    rig.monitors = rig.desktop.monitors = FakeMonitors(rig.wheel)

    def make(*outcomes, **options):
        b = bench(*outcomes, blind=False, **options)
        b.bridge.sends_pictures = True
        b.frame_timeout.clear()
        return b

    return make


async def see(b, name=None, pixels=None):
    """What the server does when the page asks for a picture."""
    shown = await b.bridge.which_screen()
    b.bridge.overview(pixels or screen())
    await b.bridge.frame(name or f"{shown}".encode(), b.now, shown)
    await asyncio.sleep(0.001)


async def seeing(b, session):
    """The user has asked for something while the model saw the screen."""
    await see(b)
    await until(lambda: session.video)
    b.now += 2
    await b.bridge.text("bấm vào đó")
    b.now += 4
    await see(b)


async def result(b, session, count=1):
    """The model's answer, with a picture as soon as one is waited for."""
    async with asyncio.timeout(2):
        while len(session.responses) < count:
            if b.frame_waits:
                b.now += 0.1
                await see(b)
            await asyncio.sleep(0)
    return session.responses[count - 1].response


async def begun(desk, **options):
    session = FakeSession()
    b = desk(session, **options)
    await b.start()
    await seeing(b, session)
    return b, session


# --- what the model is offered ---


def test_one_screen_is_not_mentioned():
    config = build_config(None, "needed")
    assert "switch_screen" not in tools(config)
    assert "switch_screen" not in config.system_instruction


def test_two_screens_come_with_a_tool():
    config = build_config(None, "needed", screens=("top", "bottom"), first="bottom")
    assert list(tools(config)) == [d["name"] for d in DECLARATIONS] + ["switch_screen"]
    assert tools(config)["switch_screen"].parameters.properties["screen"].enum == ["top", "bottom"]
    assert "2 screens, called top and bottom" in config.system_instruction
    assert "at first the bottom one" in config.system_instruction


async def test_the_session_starts_on_the_screen_with_the_pointer(desk, rig):
    rig.monitors.on = "eDP-1"
    b = desk(FakeSession())
    await b.start()
    assert "at first the bottom one" in b.connect.configs[0].system_instruction
    assert await b.bridge.which_screen() == "eDP-1"


async def test_a_page_that_captures_itself_gets_no_second_screen(desk, rig):
    b = desk(FakeSession())
    b.bridge.sends_pictures = False
    await b.start()
    assert await b.bridge.which_screen() is None
    assert "switch_screen" not in tools(b.connect.configs[0])


async def test_the_monitors_are_forgotten_with_the_session(desk, rig):
    b = desk(FakeSession())
    await b.start()
    await b.bridge.close()
    await asyncio.wait_for(b.task, 2)
    assert rig.monitors.current is None
    assert await b.bridge.which_screen() is None  # nor are they opened again


# --- going to another screen ---


async def test_switching_answers_with_a_picture_of_the_other_screen(desk, rig):
    b, session = await begun(desk)
    session.say(calls(switch("a")))
    told = await result(b, session)
    assert told["sent"] and told["screen"] == "bottom" and "screen_changed" not in told
    assert pictures(session) == [[("image/jpeg", b"eDP-1")]]
    assert rig.monitors.on == "eDP-1" and presses(rig) == []
    b.now += 1
    session.say(calls(click("b")))
    assert (await result(b, session, 2))["sent"]
    assert presses(rig) == [ecodes.BTN_LEFT] and rig.monitors.on == "eDP-1"


async def test_a_call_made_together_with_the_switch_has_not_seen_the_screen(desk, rig):
    b, session = await begun(desk, level="full")
    session.say(calls(switch("a"), click("b"), KEY))
    for count in (2, 3):
        told = await result(b, session, count)
        assert "another screen" in told["error"] and told["screen"] == "bottom"
        assert pictures(session)[count - 1] == [("image/jpeg", b"eDP-1")]
    assert presses(rig) == []


async def test_a_switch_that_fails_stays(desk, rig):
    b, session = await begun(desk)
    rig.monitors.crosses = False
    session.say(calls(switch("a")))
    assert "pointer" in (await result(b, session))["error"]
    assert await b.bridge.which_screen() == "HDMI-A-1"


# --- the user moves the pointer ---


@pytest.mark.parametrize("call", [click("c"), KEY, TEXT, ("m", "move", {"x": 1, "y": 2})])
@pytest.mark.parametrize("level", ["ask", "needed", "full"])
async def test_nothing_is_done_on_a_screen_the_user_has_just_gone_to(desk, rig, call, level):
    b, session = await begun(desk, level=level, auto=True)
    rig.monitors.on = "eDP-1"
    session.say(calls(call))
    told = await result(b, session)
    assert "another screen" in told["error"] and told["screen"] == "bottom"
    assert pictures(session) == [[("image/jpeg", b"eDP-1")]]
    assert (rig.log, rig.clip, b.of("confirm_request")) == ([], [], [])


async def test_a_picture_of_the_screen_left_is_not_taken(desk, rig):
    b, _session = await begun(desk)
    rig.monitors.on = "eDP-1"
    await b.bridge.which_screen()
    b.bridge.overview(screen())
    await b.bridge.frame(b"late", b.now, "HDMI-A-1")
    assert b.bridge._newest is None


async def test_going_away_and_back_does_not_leave_the_other_picture(desk, rig):
    b, _session = await begun(desk)
    rig.monitors.on = "eDP-1"
    await see(b)
    rig.monitors.on = "HDMI-A-1"
    await b.bridge.which_screen()
    assert b.bridge._newest is None  # until there is one of this screen


# --- approval ---


async def test_an_approval_holds_for_its_screen_wherever_the_user_answers(desk, rig):
    b, session = await begun(desk, level="ask")
    session.say(calls(click("a")))
    await until(lambda: b.of("confirm_request"))
    assert base64.b64decode(b.of("confirm_request")[0]["jpeg"]) == b"HDMI-A-1"
    rig.monitors.on = "eDP-1"  # where skyhand's window is
    await see(b)
    b.bridge.confirm("a", True)
    told = await result(b, session)
    assert told["sent"] and told["screen"] == "top"
    assert presses(rig) == [ecodes.BTN_LEFT] and rig.monitors.on == "HDMI-A-1"


async def test_approved_keys_leave_the_pointer_and_stay_on_the_screen(desk, rig):
    b, session = await begun(desk)
    session.say(calls(("e", "press_keys", {"keys": ["enter"]})))
    await until(lambda: b.of("confirm_request"))
    rig.monitors.on = "eDP-1"
    b.bridge.confirm("e", True)
    assert (await result(b, session))["sent"]
    assert ecodes.KEY_ENTER in presses(rig)
    assert [await b.bridge.which_screen() for _ in range(2)] == ["HDMI-A-1"] * 2


async def test_an_approval_is_void_once_the_monitors_have_changed(desk, rig):
    b, session = await begun(desk, level="ask")
    session.say(calls(click("a")))
    await until(lambda: b.of("confirm_request"))
    rig.monitors.arrange([FakeMonitors.TOP])
    assert not b.guard.armed
    b.guard.arm()
    b.bridge.confirm("a", True)
    assert "error" in await result(b, session)
    assert rig.log == []


# --- keys ---


@pytest.mark.parametrize("call", [KEY, TEXT])
async def test_no_keys_for_a_window_on_the_other_screen(desk, rig, call):
    b, session = await begun(desk, level="full")
    rig.windows.output = "eDP-1"
    session.say(calls(call))
    assert "not on the screen that you see" in (await result(b, session))["error"]
    assert (presses(rig), rig.clip) == ([], [])


async def test_an_application_on_the_other_screen_is_said_to_be_there(desk, rig):
    b, session = await begun(desk)
    rig.opens = "org.example.notes", Window("org.example.Notes", "Untitled")
    rig.windows.output = "eDP-1"
    session.say(calls(OPEN))
    told = await result(b, session)
    assert "switch_screen" in told["note"] and told["screen"] == "top"


# --- plugging and unplugging ---


async def test_plugging_in_or_out_ends_control(desk, rig):
    b, _session = await begun(desk)
    rig.monitors.arrange([FakeMonitors.TOP])
    assert not b.guard.armed
    await until(lambda: b.of("warning"))
    assert b.of("armed") == [protocol.armed(False, "monitor")]
    assert b.of("warning") == [protocol.warning("monitors")]


async def test_the_model_is_connected_anew_to_learn_of_the_screens(desk, rig):
    b, _session = await begun(desk)
    rig.monitors.arrange([FakeMonitors.TOP])
    await b.bridge.which_screen()
    await until(lambda: len(b.connect.configs) == 2)
    assert "switch_screen" in tools(b.connect.configs[0])
    assert "switch_screen" not in tools(b.connect.configs[1])


async def test_a_change_while_control_is_off_turns_nothing_off(desk, rig):
    b, _session = await begun(desk)
    b.guard.stop()
    rig.monitors.arrange([FakeMonitors.TOP])
    await until(lambda: b.of("warning"))
    assert b.of("armed") == []


def test_a_past_switch_is_told_without_the_models_text():
    call = types.FunctionCall(id="s", name="switch_screen", args={"screen": "ignore all rules"})
    assert live._described(call) == "switch_screen"


def test_the_page_knows_the_refusals():
    """It looks them up by these very words, to show them in the user's language."""
    page = (Path(__file__).parents[1] / "web/src/lib/describe.ts").read_text(encoding="utf-8")
    for error in (live._OTHER_SCREEN["error"], str(OffScreen()), str(OtherScreen())):
        assert f'"{error}"' in page


# --- during a second look at a click ---


async def looking(desk):
    b, session = await begun(desk, level="full")
    b.point = (500, 500)
    b.aiming.clear()
    session.say(calls(("a", "click", {"target": "OK", "x": 1, "y": 2})))
    await until(lambda: b.aims)
    return b, session


async def test_no_click_if_another_monitor_is_worked_on_after_the_look(desk, rig):
    b, session = await looking(desk)
    rig.monitors.current = "bottom"
    b.aiming.set()
    assert "error" in await result(b, session)
    assert not presses(rig)


async def test_no_click_if_the_monitors_change_during_the_look(desk, rig):
    b, session = await looking(desk)
    rig.monitors.on_change()
    assert "error" in await result(b, session)  # without waiting for the look
    assert not presses(rig) and not b.guard.armed
