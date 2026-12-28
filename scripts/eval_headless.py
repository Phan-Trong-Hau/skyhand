"""The tasks of eval/tasks.json in a hidden browser, while the machine stays yours.

The test page, the bridge and the model are those of eval.py, but the page is open in a
headless Chromium, the mouse and keyboard send their input to that page only, and the
pictures are screenshots of it. Nothing is captured, moved, typed or copied on the desktop.
It uses API quota, so it only runs with --yes-use-quota.

What it cannot show: whether input and screen capture work on the real desktop. For that
there is eval.py. Its results are kept apart, in eval/runs/headless.
"""

import argparse
import asyncio
import base64
import dataclasses
import fcntl
import io
import itertools
import json
import os
import secrets
import shutil
import signal
import sys
import tempfile
import time
from collections.abc import Callable
from contextlib import suppress
from pathlib import Path

from evdev import ecodes
from PIL import Image

import eval as real
from skyhand.__main__ import configure_logging
from skyhand.config import ConfigError, load_settings
from skyhand.input import Desktop

_FLAG = "--yes-use-quota"
_ROOT = Path(__file__).resolve().parent.parent
_WIDTH, _HEIGHT = 1920, 1080
_SHOWN = (1536, 864)  # the size of a picture, as the app sends it
_OVERVIEW = (384, 216)  # as src/skyhand/frames.py
_FRAME_EVERY = 0.15
_PORT = 8767  # not the app's, which may be running
_DOUBLE = 0.6  # seconds within which a second press in one place is a double click
# The pipe, not a port: whoever reaches a port controls the browser, which can read the user's files.
FLAGS = (
    "--headless=new",
    "--remote-debugging-pipe",
    "--no-first-run",
    "--disable-extensions",
    "--disable-features=BraveBlockScreenFingerprinting",
)
_LARGEST = 64 * 1024 * 1024  # of one message: a screenshot
_BROWSERS = ("brave-browser", "chromium", "chromium-browser", "google-chrome")

_BUTTONS = {ecodes.BTN_LEFT: ("left", 1), ecodes.BTN_RIGHT: ("right", 2)}
_BUTTONS[ecodes.BTN_MIDDLE] = ("middle", 4)
_CTRL, _SHIFT = 2, 8  # the protocol's modifier bits
_MODIFIERS = {
    ecodes.KEY_LEFTCTRL: (_CTRL, "Control", 17),
    ecodes.KEY_LEFTSHIFT: (_SHIFT, "Shift", 16),
}
_NAMED = {
    ecodes.KEY_ENTER: ("Enter", 13, "\r"),
    ecodes.KEY_TAB: ("Tab", 9, None),
    ecodes.KEY_SPACE: (" ", 32, " "),
    ecodes.KEY_BACKSPACE: ("Backspace", 8, None),
    ecodes.KEY_HOME: ("Home", 36, None),
    ecodes.KEY_END: ("End", 35, None),
    ecodes.KEY_PAGEUP: ("PageUp", 33, None),
    ecodes.KEY_PAGEDOWN: ("PageDown", 34, None),
    ecodes.KEY_UP: ("ArrowUp", 38, None),
    ecodes.KEY_DOWN: ("ArrowDown", 40, None),
    ecodes.KEY_LEFT: ("ArrowLeft", 37, None),
    ecodes.KEY_RIGHT: ("ArrowRight", 39, None),
}
KEYS = real.DOM_KEYS  # every key that eval.py lets through
_COMMANDS = {"KeyA": "selectAll", "KeyC": "copy", "KeyZ": "undo"}  # of Ctrl, done by the browser

# The page only starts full screen, with a shared screen that shows its own check: left magenta,
# right green. A hidden browser has neither, but its page already is all there is.
_STUBS = """
navigator.mediaDevices.getDisplayMedia = async () => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 64, height: 36 });
  const g = canvas.getContext("2d");
  const paint = () => {
    g.fillStyle = "#ff00ff"; g.fillRect(0, 0, 32, 36);
    g.fillStyle = "#00ff00"; g.fillRect(32, 0, 32, 36);
  };
  paint(); setInterval(paint, 100);
  return canvas.captureStream(10);
};
let full = null;
Object.defineProperty(Document.prototype, "fullscreenElement", { get: () => full });
const become = async (element) => {
  full = element;
  document.dispatchEvent(new Event("fullscreenchange"));
};
Element.prototype.requestFullscreen = function () { return become(this); };
Document.prototype.exitFullscreen = () => become(null);
"""


class _Device:
    """One of the three devices of a Desktop: what is written goes on at each syn."""

    def __init__(self, browser: "Browser"):
        self._browser, self._events = browser, []

    def write(self, kind: int, code: int, value: int) -> None:
        self._events.append((kind, code, value))

    def syn(self) -> None:
        events, self._events = self._events, []
        self._browser.input(events)

    def close(self) -> None:
        pass


class Browser:
    """Turns the writes of the virtual devices into input of the page."""

    def __init__(self, send: Callable[[str, dict], None]):
        self._send = send
        self._x = self._y = 0
        self._held = 0  # mouse buttons, as the protocol's bits
        self._modifiers = 0
        self._last_press = (float("-inf"), None, 0)  # when, where, how many in a row
        self._clipboard = ""
        self._down: set[int] = set()  # keys

    def devices(self) -> tuple[_Device, _Device, _Device]:
        """The pointer, keyboard and wheel."""
        return _Device(self), _Device(self), _Device(self)

    async def copy(self, text: str) -> None:
        self._clipboard = text

    def input(self, events: list[tuple[int, int, int]]) -> None:
        moved = False
        for kind, code, value in events:
            if kind == ecodes.EV_ABS:
                pixels = _WIDTH if code == ecodes.ABS_X else _HEIGHT
                at = min(pixels - 1, round(value / 65535 * pixels))
                if code == ecodes.ABS_X:
                    moved, self._x = moved or at != self._x, at
                else:
                    moved, self._y = moved or at != self._y, at
            elif kind == ecodes.EV_REL and code == ecodes.REL_WHEEL:
                self._mouse("mouseWheel", deltaX=0, deltaY=-value * 120)
            elif kind == ecodes.EV_KEY and code in _BUTTONS:
                self._button(code, value)
            elif kind == ecodes.EV_KEY:
                self._key(code, value)
        if moved:
            held = next((name for name, bit in _BUTTONS.values() if self._held & bit), "none")
            self._mouse("mouseMoved", button=held)

    def _mouse(self, kind: str, **more) -> None:
        params = {"type": kind, "x": self._x, "y": self._y, "buttons": self._held}
        self._send("Input.dispatchMouseEvent", params | {"modifiers": self._modifiers} | more)

    def _button(self, code: int, value: int) -> None:
        name, bit = _BUTTONS[code]
        when, where, count = self._last_press
        if value:
            now, here = time.monotonic(), (self._x, self._y, code)
            count = count + 1 if here == where and now - when < _DOUBLE else 1
            self._last_press = now, here, count
            self._held |= bit
            self._mouse("mousePressed", button=name, clickCount=count)
        else:
            self._held &= ~bit
            self._mouse("mouseReleased", button=name, clickCount=count)

    def _key(self, code: int, value: int) -> None:
        if bool(value) == (code in self._down):  # the kernel passes on changes only
            return
        self._down ^= {code}
        text = None
        if code in _MODIFIERS:
            bit, key, virtual = _MODIFIERS[code]
            self._modifiers = self._modifiers | bit if value else self._modifiers & ~bit
        elif code in _NAMED:
            key, virtual, text = _NAMED[code]
        else:
            name = KEYS[code]  # KeyA, Digit1
            key, virtual = name[-1].lower(), ord(name[-1])
            text = None if self._modifiers & _CTRL else key
        params = {"code": KEYS[code], "key": key, "windowsVirtualKeyCode": virtual}
        params |= {"modifiers": self._modifiers}
        if not value:
            self._send("Input.dispatchKeyEvent", params | {"type": "keyUp"})
            return
        if text:
            params |= {"type": "keyDown", "text": text}
        else:
            params["type"] = "rawKeyDown"
        ctrl = self._modifiers & _CTRL and code not in _MODIFIERS
        if ctrl and KEYS[code] in _COMMANDS:
            params["commands"] = [_COMMANDS[KEYS[code]]]
        self._send("Input.dispatchKeyEvent", params)
        if ctrl and KEYS[code] == "KeyV":  # the browser's clipboard is not ours
            self._send("Input.insertText", {"text": self._clipboard})


class Protocol:
    """The DevTools connection to the page. Input is sent in the order it was made."""

    def __init__(self, reader: asyncio.StreamReader, write: Callable[[bytes], object]):
        self._reader, self._send = reader, write
        self.session: str | None = None  # of the page, once attached to it
        self._ids = itertools.count(1)
        self._waiting: dict[int, asyncio.Future] = {}
        self._queue: asyncio.Queue = asyncio.Queue()
        self._tasks = [asyncio.create_task(t) for t in (self._read(), self._write())]

    def post(self, method: str, params: dict) -> None:
        self._queue.put_nowait((method, params))

    async def call(self, method: str, **params) -> dict:
        number = next(self._ids)
        self._waiting[number] = answer = asyncio.get_running_loop().create_future()
        message = {"id": number, "method": method, "params": params}
        if self.session:
            message["sessionId"] = self.session
        self._send(json.dumps(message).encode() + b"\0")
        return await asyncio.wait_for(answer, 10)

    async def attach(self) -> None:
        for _ in range(100):  # a browser that just started may have none yet
            targets = (await self.call("Target.getTargets"))["targetInfos"]
            if page := next((t for t in targets if t["type"] == "page"), None):
                break
            await asyncio.sleep(0.1)
        else:
            raise RuntimeError("the browser opened no page")
        answer = await self.call("Target.attachToTarget", targetId=page["targetId"], flatten=True)
        self.session = answer["sessionId"]

    async def run(self, script: str) -> object:
        """Evaluate it as if the user had just clicked."""
        answer = await self.call(
            "Runtime.evaluate",
            expression=script,
            userGesture=True,
            awaitPromise=True,
            returnByValue=True,
        )
        return answer["result"].get("value")

    async def _write(self) -> None:
        while True:
            method, params = await self._queue.get()
            await self.call(method, **params)

    async def _read(self) -> None:
        while True:
            message = json.loads((await self._reader.readuntil(b"\0"))[:-1])
            if answer := self._waiting.pop(message.get("id"), None):
                if "error" in message:
                    answer.set_exception(RuntimeError(message["error"].get("message")))
                else:
                    answer.set_result(message.get("result", {}))

    def close(self) -> None:
        for task in self._tasks:
            task.cancel()


class HeadlessPage(real.Page):
    """Its pictures are the screenshots, not what the page takes from the faked share."""

    def frame(self, jpeg: bytes) -> None:
        pass

    def screenshot(self, png: bytes) -> None:
        picture = Image.open(io.BytesIO(png)).convert("RGB").resize(_SHOWN, Image.BILINEAR)
        jpeg = io.BytesIO()
        picture.save(jpeg, "JPEG", quality=70)
        if self.on_frame and self.ok():
            overview = picture.convert("L").resize(_OVERVIEW, Image.BILINEAR).tobytes()
            self.on_frame(jpeg.getvalue(), overview)


async def _photograph(protocol: Protocol, page: HeadlessPage) -> None:
    while True:
        if page.on_frame:
            shot = await protocol.call("Page.captureScreenshot", format="png")
            page.screenshot(base64.b64decode(shot["data"]))
        await asyncio.sleep(_FRAME_EVERY)


async def _start(browser_path: str, *flags: str):
    """The browser, and a connection to it over the file descriptors 3 and 4 that it expects."""
    commands, to_browser = os.pipe()
    from_browser, answers = os.pipe()

    def place() -> None:  # in the child; copies first, as either end may sit at 3 or 4
        ends = [fcntl.fcntl(end, fcntl.F_DUPFD, 10) for end in (commands, answers)]
        for end, number in zip(ends, (3, 4), strict=True):
            os.dup2(end, number)

    try:
        process = await asyncio.create_subprocess_exec(
            browser_path,
            *FLAGS,
            *flags,
            "about:blank",
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.DEVNULL,
            pass_fds=(3, 4),
            preexec_fn=place,
            start_new_session=True,  # see stop_browser
        )
    except BaseException:
        os.close(to_browser)
        os.close(from_browser)
        raise
    finally:
        os.close(commands)
        os.close(answers)
    loop = asyncio.get_running_loop()
    reader = asyncio.StreamReader(limit=_LARGEST)
    await loop.connect_read_pipe(
        lambda: asyncio.StreamReaderProtocol(reader), os.fdopen(from_browser, "rb", 0)
    )
    writer, _ = await loop.connect_write_pipe(asyncio.Protocol, os.fdopen(to_browser, "wb", 0))
    return process, reader, writer


async def stop_browser(process: asyncio.subprocess.Process) -> None:
    """End it and all that it started: the command is often a script around the browser."""
    for signal_, wait in ((signal.SIGTERM, 5), (signal.SIGKILL, 1)):
        with suppress(ProcessLookupError):
            os.killpg(process.pid, signal_)
        with suppress(TimeoutError):
            await asyncio.wait_for(process.wait(), wait)
            wait = 0
        await asyncio.sleep(0.2)


async def _open(protocol: Protocol, url: str, ready: asyncio.Event) -> None:
    """Load the test page and press its two buttons, as the user does for eval.py."""
    await protocol.call("Page.enable")
    await protocol.call(
        "Emulation.setDeviceMetricsOverride",
        width=_WIDTH,
        height=_HEIGHT,
        screenWidth=_WIDTH,
        screenHeight=_HEIGHT,
        deviceScaleFactor=1,
        mobile=False,
    )
    await protocol.call("Emulation.setFocusEmulationEnabled", enabled=True)
    await protocol.call("Page.addScriptToEvaluateOnNewDocument", source=_STUBS)
    await protocol.call("Page.navigate", url=url)
    for _ in range(100):  # until the page's script listens to its buttons
        with suppress(RuntimeError):  # between the two documents
            if await protocol.run("location.port !== '' && document.readyState === 'complete'"):
                break
        await asyncio.sleep(0.1)
    for button in ("share", "start"):
        for _ in range(100):
            if await protocol.run(f"document.getElementById('{button}')?.disabled === false"):
                break
            await asyncio.sleep(0.1)
        await protocol.run(f"document.getElementById('{button}').click()")
    try:
        await asyncio.wait_for(ready.wait(), 15)
    except TimeoutError:
        said = await protocol.run("document.getElementById('message')?.textContent")
        raise RuntimeError(f"the test page did not start. It says: {said!r}") from None


async def _run(settings, tasks: list[dict], scenes: dict, browser_path: str) -> int:
    profile = Path(tempfile.mkdtemp(prefix="skyhand-eval-"))
    listener = real.bind(settings)
    real._RUNS = real._RUNS / "headless"
    folder = real.RunFolder(settings, len(tasks))
    real.Page = HeadlessPage  # the session builds its page by this name
    token = secrets.token_urlsafe(24)
    real.secrets.token_urlsafe = lambda _: token  # so that the address is known here
    process = protocol = None
    try:
        process, reader, writer = await _start(
            browser_path, f"--user-data-dir={profile}", f"--window-size={_WIDTH},{_HEIGHT}"
        )
        protocol = Protocol(reader, writer.write)
        try:
            await protocol.attach()
            browser = Browser(protocol.post)
            pointer, keyboard, wheel = browser.devices()
            session = real._Session(
                settings,
                Desktop(pointer, keyboard, browser.copy, wheel=wheel),
                tasks,
                scenes,
                folder,
            )
            running = asyncio.create_task(session.run(listener))
            photos = asyncio.create_task(_photograph(protocol, session._page))
            try:
                url = f"http://127.0.0.1:{settings.port}/#{token}"
                await _open(protocol, url, session._page.ready)
                await running
            finally:
                photos.cancel()
                if not running.done():
                    session.stop.trip("the test page could not be used")
                    await running
        finally:
            protocol.close()
            writer.close()
        run = folder.save(session.evaluation.results, session.stop.reason)
        print(f"\n{real.show([run])}\n\nKept in {folder.path}")
        return int(session.stop.reason is not None)
    finally:
        listener.close()
        if process:
            await stop_browser(process)
        shutil.rmtree(profile, ignore_errors=True)


def main() -> None:
    parser = argparse.ArgumentParser(
        allow_abbrev=False,
        description="Run the tasks of eval.py in a hidden browser. The desktop is not touched. "
        "Pictures of the test page go to Gemini, which uses API quota.",
    )
    parser.add_argument(_FLAG, action="store_true", dest="agreed", help="needed to run")
    parser.add_argument("--only", metavar="ID,ID", help="run only these tasks")
    args = parser.parse_args()
    if not args.agreed:
        parser.error(f"this uses API quota; add {_FLAG} if you agree")
    scenes, tasks = real.load_tasks()
    if args.only:
        wanted = args.only.split(",")
        if unknown := set(wanted) - {task["id"] for task in tasks}:
            sys.exit(f"No such task: {', '.join(sorted(unknown))}")
        tasks = [task for task in tasks if task["id"] in wanted]
    browser = next((path for name in _BROWSERS if (path := shutil.which(name))), None)
    if not browser:
        sys.exit("No Chromium-based browser is installed.")
    configure_logging()
    try:
        settings = load_settings(os.environ, _ROOT / ".env")
    except ConfigError as exc:
        sys.exit(str(exc))
    settings = dataclasses.replace(settings, port=_PORT)
    sys.exit(asyncio.run(_run(settings, tasks, scenes, browser)))


if __name__ == "__main__":
    main()
