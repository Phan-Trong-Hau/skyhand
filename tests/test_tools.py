import asyncio

import pytest
from fakes import an_app, names
from google.genai import types

from skyhand.safety import Guard
from skyhand.tools import DECLARATIONS, SETTLE, declarations, dispatch

OK = {"ok": True}


@pytest.fixture
def guard():
    g = Guard()
    g.arm()
    return g


@pytest.mark.parametrize(
    "name,args",
    [
        ("move", {"x": 1, "y": 2}),
        ("click", {"x": 1, "y": 2}),
        ("click", {"x": 0, "y": 1000, "button": "right", "count": 2}),
        ("drag", {"x1": 0, "y1": 0, "x2": 900, "y2": 900}),
        ("scroll", {"x": 1, "y": 2, "dy": -10}),
        ("type_text", {"text": "x" * 2000}),
        ("press_keys", {"keys": ["ctrl", "shift", "v"]}),
    ],
)
async def test_good_calls(rig, guard, name, args):
    assert await dispatch(name, args, rig.desktop, guard) == OK
    assert rig.log and rig.sleeps[-1] == SETTLE[name]


def test_settle_times():
    assert SETTLE == {
        "move": 0.2,
        "scroll": 0.35,
        "type_text": 0.35,
        "click": 0.6,
        "drag": 0.6,
        "press_keys": 0.6,
        "open_app": 0.6,
        "switch_screen": 0.2,
    }


@pytest.mark.parametrize(
    "name,args",
    [
        ("move", {"x": 1, "y": 2}),
        ("click", {"x": 1, "y": 2}),
        ("drag", {"x1": 0, "y1": 0, "x2": 900, "y2": 900}),
        ("scroll", {"x": 1, "y": 2, "dy": 1}),
        ("type_text", {"text": "a"}),
        ("press_keys", {"keys": ["a"]}),
    ],
)
async def test_stop_during_settle(rig, guard, name, args):
    def hook():
        if rig.sleeps[-1] == SETTLE[name]:  # no pause inside an action is that long
            guard.stop()

    rig.hook = hook
    assert await dispatch(name, args, rig.desktop, guard) == {"error": "stopped"}
    assert rig.sleeps[-1] == SETTLE[name]


@pytest.mark.parametrize(
    "args",
    [
        None,
        {},
        {"x": 1001, "y": 0},
        {"x": -1, "y": 0},
        {"x": "5", "y": 0},
        {"x": True, "y": 0},
        {"x": 1.5, "y": 0},
        "x=1",
        [1, 2],
    ],
)
async def test_bad_args_move_nothing(rig, guard, args):
    assert "error" in await dispatch("click", args, rig.desktop, guard)
    assert rig.ptr.events == []


@pytest.mark.parametrize(
    "name,args",
    [
        ("click", {"x": 1, "y": 1, "button": "side"}),
        ("click", {"x": 1, "y": 1, "button": ["left"]}),
        ("click", {"x": 1, "y": 1, "count": 3}),
        ("click", {"x": 1, "y": 1, "count": 0}),
        ("click", {"x": 1, "y": 1, "count": True}),
        ("drag", {"x1": 0, "y1": 0, "x2": 1001, "y2": 0}),
        ("scroll", {"x": 1, "y": 1, "dy": 11}),
        ("scroll", {"x": 1, "y": 1}),
        ("type_text", {}),
        ("type_text", {"text": 5}),
        ("type_text", {"text": ""}),
        ("type_text", {"text": "x" * 2001}),
        ("type_text", {"text": "\ud800"}),
        ("press_keys", {}),
        ("press_keys", {"keys": "ctrl"}),
        ("press_keys", {"keys": []}),
        ("press_keys", {"keys": ["a"] * 5}),
        ("press_keys", {"keys": [1]}),
        ("press_keys", {"keys": ["a", None]}),
        ("press_keys", {"keys": ["hyperspace"]}),
        ("press_keys", {"keys": ["ctrl+c"]}),
    ],
)
async def test_invalid_calls_emit_nothing(rig, guard, name, args):
    result = await dispatch(name, args, rig.desktop, guard)
    assert set(result) == {"error"} and result["error"]
    assert rig.log == [] and rig.clip == []


async def test_bad_args_do_not_use_budget(rig):
    g = Guard(1)
    g.arm()
    assert "error" in await dispatch("click", {"x": 1001, "y": 0}, rig.desktop, g)
    assert "error" in await dispatch("press_keys", {"keys": ["hyperspace"]}, rig.desktop, g)
    assert await dispatch("click", {"x": 1, "y": 1}, rig.desktop, g) == OK
    assert await dispatch("click", {"x": 1, "y": 1}, rig.desktop, g) == {
        "error": "action limit reached, ask the user"
    }


async def test_disarmed(rig):
    result = await dispatch("click", {"x": 1, "y": 1}, rig.desktop, Guard())
    assert result == {"error": "control is off"}
    assert rig.log == []


async def test_stop_mid_drag(rig, guard):
    def hook():
        if "BTN_LEFT:1" in names(rig.ptr.events):
            guard.stop()

    rig.hook = hook
    args = {"x1": 0, "y1": 0, "x2": 900, "y2": 900}
    assert await dispatch("drag", args, rig.desktop, guard) == {"error": "stopped"}
    assert names(rig.ptr.events)[-1] == "BTN_LEFT:0"
    assert names(rig.ptr.events).count("ABS_X") == 1


async def test_stop_then_rearm_still_aborts(rig, guard):
    def hook():
        guard.stop()
        guard.arm()

    rig.hook = hook
    assert await dispatch("click", {"x": 1, "y": 1}, rig.desktop, guard) == {"error": "stopped"}
    assert "BTN_LEFT:1" not in names(rig.ptr.events)


async def test_stop_aborts_a_queued_call(rig, guard):
    async def yielding(_):
        await asyncio.sleep(0)

    rig.desktop.sleep = yielding
    first = asyncio.create_task(dispatch("press_keys", {"keys": ["a"]}, rig.desktop, guard))
    second = asyncio.create_task(dispatch("press_keys", {"keys": ["b"]}, rig.desktop, guard))
    await asyncio.sleep(0)
    guard.stop()
    guard.arm()
    assert await first == await second == {"error": "stopped"}
    assert names(rig.kbd.events) == ["KEY_A:1", "KEY_A:0"]


async def test_cancel_propagates_and_releases(rig, guard):
    def hook():
        if "BTN_LEFT:1" in names(rig.ptr.events):
            raise asyncio.CancelledError

    rig.hook = hook
    with pytest.raises(asyncio.CancelledError):
        await dispatch("click", {"x": 1, "y": 1}, rig.desktop, guard)
    assert names(rig.ptr.events)[-1] == "BTN_LEFT:0"


async def test_action_errors_are_returned(rig, guard):
    async def broken(_):
        raise RuntimeError("wl-copy not found")

    rig.desktop.clipboard = broken
    result = await dispatch("type_text", {"text": "a"}, rig.desktop, guard)
    assert result == {"error": "wl-copy not found"}
    assert rig.kbd.events == []


async def test_unknown_tool(rig, guard):
    assert await dispatch("reboot", {}, rig.desktop, guard) == {"error": "unknown tool: 'reboot'"}
    assert rig.log == []


@pytest.mark.parametrize(
    "keys",
    [
        ["ctrl", "alt", "delete"],
        ["ctrl+alt+delete"],
        ["power"],
        ["alt", "printscreen"],
    ],
)
async def test_blocked_combo_emits_nothing(rig, guard, keys):
    result = await dispatch("press_keys", {"keys": keys}, rig.desktop, guard)
    assert result == {"error": "blocked key combination"}
    assert rig.log == []


async def test_press_keys_needs_arming(rig):
    result = await dispatch("press_keys", {"keys": ["a"]}, rig.desktop, Guard())
    assert result == {"error": "control is off"}
    assert rig.log == []


def test_declarations_are_valid():
    for declaration in DECLARATIONS:
        types.FunctionDeclaration(**declaration)
    assert [d["name"] for d in DECLARATIONS] == [
        "move",
        "click",
        "drag",
        "scroll",
        "type_text",
        "press_keys",
        "open_app",
    ]
    assert all(d["behavior"] == "BLOCKING" for d in DECLARATIONS)
    assert all("0-1000" in d["description"] for d in DECLARATIONS[:4])


async def test_non_string_tool_name(rig, guard):
    assert "error" in await dispatch(["click"], {}, rig.desktop, guard)
    assert rig.log == []


async def test_open_app_starts_what_was_found_not_what_was_named(rig, guard):
    rig.opens = "org.example.notes", object()
    called = {"name": "rm -rf ~", "command": "xterm", "args": ["x"]}
    result = await dispatch("open_app", called, rig.desktop, guard, app=an_app())
    assert result == {"ok": True, "window": "active"}
    assert rig.launched == [("/usr/bin/notes", "--new")] and rig.log == []


async def test_open_app_needs_an_application_that_was_found(rig, guard):
    assert "error" in await dispatch("open_app", {"name": "Notes"}, rig.desktop, guard)
    assert rig.launched == []


@pytest.mark.parametrize(
    "name", [None, "", 5, ["Notes"], "/usr/bin/notes", "a\\b", "a\nb", "a\0", "x" * 101]
)
async def test_what_is_no_name_opens_nothing(rig, guard, name):
    result = await dispatch("open_app", {"name": name}, rig.desktop, guard, app=an_app())
    assert set(result) == {"error"} and rig.launched == []


async def test_open_app_needs_control_and_counts(rig):
    guard = Guard(max_actions=1)
    call = "open_app", {"name": "Notes"}, rig.desktop, guard
    assert await dispatch(*call, app=an_app()) == {"error": "control is off"}
    guard.arm()
    assert "ok" in await dispatch(*call, app=an_app())
    limit = {"error": "action limit reached, ask the user"}
    assert await dispatch(*call, app=an_app()) == limit
    assert len(rig.launched) == 1


async def test_stop_while_waiting_for_the_window_ends_the_wait(rig, guard):
    rig.hook = guard.stop
    result = await dispatch("open_app", {"name": "Notes"}, rig.desktop, guard, app=an_app())
    assert result == {"error": "stopped"}
    assert len(rig.sleeps) == 1 and rig.windows.asked == []


@pytest.mark.parametrize("args", [{}, {"screen": 1}, {"screen": ""}, {"screen": "x" * 41}])
async def test_switch_screen_needs_a_name(rig, guard, args):
    assert "screen must be" in (await dispatch("switch_screen", args, rig.desktop, guard))["error"]


async def test_switch_screen_with_one_monitor(rig, guard):
    result = await dispatch("switch_screen", {"screen": "bottom"}, rig.desktop, guard)
    assert result == {"error": "no such screen; there are: only one"}
    assert rig.log == []


def test_switch_screen_is_offered_with_several_monitors_only():
    assert declarations([]) == DECLARATIONS
    *others, switch = declarations(["left", "right"])
    assert others == DECLARATIONS
    types.FunctionDeclaration(**switch)
    assert switch["parameters"]["properties"]["screen"]["enum"] == ["left", "right"]
