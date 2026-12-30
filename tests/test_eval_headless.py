"""What the fake mouse and keyboard of scripts/eval_headless.py send to the hidden browser."""

import asyncio
import json
import sys
from pathlib import Path

from evdev import ecodes

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import eval_headless as headless

from skyhand.input import Desktop


async def nothing(*_):
    pass


def desktop():
    sent = []
    browser = headless.Browser(lambda method, params: sent.append((method, params)))
    pointer, keyboard, wheel = browser.devices()
    return Desktop(pointer, keyboard, browser.copy, sleep=nothing, wheel=wheel), sent


def of(sent, *kinds):
    return [params for _, params in sent if params.get("type") in kinds]


async def test_a_click_lands_at_the_point_in_pixels_of_the_page():
    d, sent = desktop()
    await d.click(500, 250)
    pressed, released = of(sent, "mousePressed", "mouseReleased")
    assert (pressed["x"], pressed["y"], pressed["button"]) == (960, 270, "left")
    assert released["type"] == "mouseReleased" and pressed["clickCount"] == 1


async def test_a_double_click_counts_two_and_a_right_click_is_right():
    d, sent = desktop()
    await d.click(100, 100, count=2)
    assert [p["clickCount"] for p in of(sent, "mousePressed")] == [1, 2]
    await d.click(900, 900, "right")
    assert of(sent, "mousePressed")[-1]["button"] == "right"


async def test_a_drag_moves_with_the_button_held():
    d, sent = desktop()
    await d.drag(100, 100, 800, 800)
    kinds = [p["type"] for p in of(sent, "mousePressed", "mouseMoved", "mouseReleased")]
    between = kinds[kinds.index("mousePressed") + 1 : kinds.index("mouseReleased")]
    assert between and set(between) == {"mouseMoved"}
    held = [p for p in of(sent, "mouseMoved") if p["buttons"]]
    assert held and {p["button"] for p in held} == {"left"}  # without it the page sees no drag
    assert of(sent, "mouseReleased")[-1]["x"] == 1536


async def test_scrolling_down_turns_the_wheel_down():
    d, sent = desktop()
    await d.scroll(500, 500, 2)
    assert [p["deltaY"] for p in of(sent, "mouseWheel")] == [120, 120]


async def test_typing_pastes_the_text_after_the_keys_that_the_page_expects():
    d, sent = desktop()
    await d.type_text("Phở bò")
    methods = [(m, p.get("code") or p.get("text")) for m, p in sent]
    assert methods.index(("Input.dispatchKeyEvent", "KeyV")) < methods.index(
        ("Input.insertText", "Phở bò")
    )
    assert [p["code"] for p in of(sent, "rawKeyDown", "keyDown")] == ["ControlLeft", "KeyV"]


async def test_enter_is_a_real_key_press():
    d, sent = desktop()
    await d.press(["enter"])
    down = of(sent, "keyDown", "rawKeyDown")[0]
    assert (down["code"], down["key"], down["windowsVirtualKeyCode"], down["text"]) == (
        "Enter",
        "Enter",
        13,
        "\r",
    )
    assert ecodes.KEY_ENTER in headless.KEYS


async def test_a_key_already_down_does_not_go_down_again():  # as the kernel has it
    d, sent = desktop()
    await d.press(["tab", "tab", "tab"])
    keys = [p["type"] for m, p in sent if m == "Input.dispatchKeyEvent"]
    assert keys == ["rawKeyDown", "keyUp"]


async def test_the_browser_is_driven_over_a_pipe_that_no_other_process_can_open():
    assert "--remote-debugging-pipe" in headless.FLAGS
    assert not [flag for flag in headless.FLAGS if flag.startswith("--remote-debugging-port")]
    reader, sent = asyncio.StreamReader(), bytearray()
    protocol = headless.Protocol(reader, sent.extend)
    protocol.session = "S1"
    asked = asyncio.create_task(protocol.call("Page.enable"))
    await asyncio.sleep(0)
    assert sent.endswith(b"\0") and json.loads(sent[:-1]) == {
        "id": 1,
        "method": "Page.enable",
        "params": {},
        "sessionId": "S1",
    }
    reader.feed_data(b'{"method": "an.event"}\0{"id": 1, "result": {"a": 2}}\0')
    assert await asked == {"a": 2}
    protocol.close()


async def test_stopping_the_browser_stops_what_its_launcher_started():
    # brave-browser is a script: ending it alone leaves the browser running
    launcher = await asyncio.create_subprocess_exec(
        "sh",
        "-c",
        "sleep 60 & echo $!; wait",
        stdout=asyncio.subprocess.PIPE,
        start_new_session=True,
    )
    child = int(await launcher.stdout.readline())
    await headless.stop_browser(launcher)
    for _ in range(100):
        state = Path(f"/proc/{child}/stat")
        if not state.exists() or state.read_text().split()[2] == "Z":
            break
        await asyncio.sleep(0.02)
    else:
        raise AssertionError("the child is still running")


async def test_attaching_waits_for_the_browser_to_open_its_page():
    reader = asyncio.StreamReader()
    lists = [[], [{"type": "page", "targetId": "T"}]]

    def answer(message):
        asked = json.loads(message[:-1])
        result = (
            {"sessionId": "S"} if "attach" in asked["method"] else {"targetInfos": lists.pop(0)}
        )
        reader.feed_data(json.dumps({"id": asked["id"], "result": result}).encode() + b"\0")

    protocol = headless.Protocol(reader, answer)
    await protocol.attach()
    assert protocol.session == "S"
    protocol.close()
