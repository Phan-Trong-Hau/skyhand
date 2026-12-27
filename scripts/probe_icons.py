"""Measure how often the real Gemini Live model hits small buttons that show only an icon.

The bridge and the model are real, and it uses API quota, so it only runs with
--yes-use-quota. The screens are made up (icon_screens.py), and the mouse and keyboard are the
tests' fakes: nothing real is captured, moved or clicked. The key is never printed.

A session asks for one button on each of five screens, in turn in English or Vietnamese. As
soon as one is clicked the screen changes to the next: at once, or, every other time, through
a picture of "Loading", so that the answer to the click does not show the next one.
Pictures go to the bridge as the page sends them.

A variant changes what the model is told, to try an idea on the same screens. Each session
is added to --out as a line of JSON, and one that is there already is not run again;
--report compares the variants in such a file.
"""

import argparse
import asyncio
import copy
import json
import os
import statistics
import sys
import time
from collections import defaultdict
from collections.abc import Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass
from math import comb
from pathlib import Path

from evdev import ecodes
from google.genai import types
from icon_screens import HEIGHT, KINDS, WIDTH, Desktop, Target, desktop
from PIL import Image, ImageDraw, ImageFont

from skyhand.aim import Doubt, gemini_aim
from skyhand.config import load_settings
from skyhand.input import Desktop as Input
from skyhand.live import LiveBridge, gemini_connect
from skyhand.safety import Guard
from skyhand.screen import Picture, encode
from skyhand.tools import DECLARATIONS
from skyhand.wayland import Raw

_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(_ROOT / "tests"))
from fakes import FakeDevice

_FLAG = "--yes-use-quota"
SCREENS = 5  # in a session: with more, the context grows and the quota of a minute runs out
_FRAME_EVERY = 0.12  # as the page does while armed
_LOADING = 1.5  # seconds
_LOOK = 2.4  # seconds for which the model sees a screen before the next request
_CONNECT_SECONDS = 20
_TURN_SECONDS = 20
_ABS_MAX = 65535


def _same(value):
    return value


@dataclass(frozen=True)
class Variant:
    """What is different from the app, if anything."""

    config: Callable[[types.LiveConnectConfig], object] = _same  # changes it in place
    arguments: Callable[[dict], dict] = _same  # of a click, made into those of the app
    part: Callable[[types.FunctionResponsePart], object] = _same  # the picture in an answer
    second_look: bool = False
    close_up_only: bool = False  # the second look gets no picture of the whole screen


def _with_click(change: Callable[[dict], object] = _same) -> Callable:
    """Declare the click tool without "target", as it was, and then changed."""

    def config(config: types.LiveConnectConfig) -> None:
        tools = copy.deepcopy(DECLARATIONS)
        click = next(tool for tool in tools if tool["name"] == "click")["parameters"]
        del click["properties"]["target"], click["properties"]["control"]
        click["required"].remove("target")
        change(click)
        click["property_ordering"] = list(click["properties"])
        config.tools = [{"function_declarations": tools}]

    return config


def _y_first(parameters: dict) -> None:
    fields = parameters["properties"]
    parameters["properties"] = {"y": fields["y"], "x": fields["x"]} | fields
    parameters["required"] = ["y", "x"]


def _boxed(parameters: dict) -> None:
    text = "[ymin, xmin, ymax, xmax] of what you click, 0-1000; its centre is clicked"
    number = {"type": "integer", "minimum": 0, "maximum": 1000}
    box = {"type": "array", "items": number, "minItems": 4, "maxItems": 4, "description": text}
    rest = {k: v for k, v in parameters["properties"].items() if k not in ("x", "y")}
    parameters["properties"] = {"box_2d": box} | rest
    parameters["required"] = ["box_2d"]


def _centre(arguments: dict) -> dict:
    top, left, bottom, right = arguments["box_2d"]
    rest = {k: v for k, v in arguments.items() if k != "box_2d"}
    return rest | {"x": round((left + right) / 2), "y": round((top + bottom) / 2)}


def _sharper(part: types.FunctionResponsePart) -> None:
    level = types.PartMediaResolutionLevel.MEDIA_RESOLUTION_ULTRA_HIGH
    part.media_resolution = types.PartMediaResolution(level=level)


VARIANTS = {
    "app": Variant(second_look=True),
    "close_up": Variant(second_look=True, close_up_only=True),
    "one_look": Variant(),  # the point of the live model, which also names the target
    "before": Variant(config=_with_click()),  # neither, as it was until this was measured
    "y_first": Variant(config=_with_click(_y_first)),
    "box": Variant(config=_with_click(_boxed), arguments=_centre),
    "ultra": Variant(config=_with_click(), part=_sharper),
}


def picture(image: Image.Image) -> Picture:
    """What the server makes of such a screen."""
    raw = image.convert("RGBX").tobytes()
    return encode(Raw(image.width, image.height, image.width * 4, "RGBX", 0, raw))


def _loading(image: Image.Image) -> Image.Image:
    dimmed = Image.blend(image, Image.new("RGB", image.size, "#101215"), 0.8)
    middle = (image.width / 2, image.height / 2)
    font = ImageFont.load_default(28)
    ImageDraw.Draw(dimmed).text(middle, "Loading...", font=font, fill="#fff", anchor="mm")
    return dimmed


class _Mouse(FakeDevice):
    """Says where the button goes down, in pixels of the screen."""

    def __init__(self, pressed: Callable[[float, float], None]):
        super().__init__()
        self._pressed = pressed
        self._at = {ecodes.ABS_X: 0, ecodes.ABS_Y: 0}

    def write(self, etype: int, code: int, value: int) -> None:
        super().write(etype, code, value)
        if etype == ecodes.EV_ABS:
            self._at[code] = value
        elif etype == ecodes.EV_KEY and value == 1:
            x, y = self._at[ecodes.ABS_X], self._at[ecodes.ABS_Y]
            self._pressed(x * WIDTH / _ABS_MAX, y * HEIGHT / _ABS_MAX)


class _Session:
    """The live session, with the variant between it and the bridge."""

    def __init__(self, session, variant: Variant, on_message):
        self._session, self._variant, self._on_message = session, variant, on_message

    async def receive(self):
        async for message in self._session.receive():
            for call in (message.tool_call and message.tool_call.function_calls) or []:
                if call.name == "click":
                    try:
                        call.args = self._variant.arguments(dict(call.args or {}))
                    except (KeyError, TypeError, ValueError):
                        pass  # the bridge refuses it, as it would in the app
            self._on_message(message)
            yield message

    async def send_realtime_input(self, **media):
        await self._session.send_realtime_input(**media)

    async def send_tool_response(self, function_responses):
        for response in function_responses:
            for part in response.parts or []:
                self._variant.part(part)
        await self._session.send_tool_response(function_responses=function_responses)


def judge(screen: Desktop, target: Target, x: float, y: float) -> dict:
    left, top, right, bottom = target.box
    hit = screen.at(x, y)
    return {
        "hit": hit is target,
        "other": hit is not None and hit is not target,
        "dx": round(x - (left + right) / 2),
        "dy": round(y - (top + bottom) / 2),
    }


class Trial:
    """One session: a request for each of its screens."""

    def __init__(self, connect, aim, variant: str, seed: int):
        self._real_connect, self._variant = connect, VARIANTS[variant]
        self._real_aim = aim
        self._language = ("en", "vi")[seed % 2]
        kinds = [KINDS[(n + seed * SCREENS) % len(KINDS)] for n in range(SCREENS)]
        self._screens = [desktop(seed, kind) for kind in kinds]
        self._late = [(n + seed // 2) % 2 == 1 for n in range(len(kinds))]
        self._pictures = [picture(screen.image) for screen, _ in self._screens]
        self._loadings = [picture(_loading(screen.image)) for screen, _ in self._screens]
        self._shown = self._pictures[0]
        self._step, self._asked, self._result = 0, 0.0, None
        self._connected, self._turn_over = asyncio.Event(), asyncio.Event()
        self._failed: str | None = None
        self._usage: types.UsageMetadata | None = None
        self._called: float | None = None
        self._looked: dict | None = None
        self._tools: list[str] = []
        self._guard = Guard()
        self._guard.level = "full"
        mouse, keys = _Mouse(self._pressed), FakeDevice()
        self._bridge = LiveBridge(
            self._connect,
            Input(mouse, keys, self._copy, wheel=FakeDevice()),
            self._guard,
            self._emit,
            language=self._language,
            aim=self._aim if self._variant.second_look else None,
        )

    async def _aim(self, jpeg: bytes, x: int, y: int, target: str):
        """The app's second look, noted."""
        began = time.monotonic()
        point = await self._real_aim(jpeg, x, y, target)
        if self._looked is None and self._result is None:
            first = judge(*self._screens[self._step], x * WIDTH / 1000, y * HEIGHT / 1000)
            self._looked = {
                "target": target,
                "look_seconds": round(time.monotonic() - began, 2),
                "look_found": isinstance(point, tuple),
                "look_doubt": isinstance(point, Doubt),
                "first_hit": first["hit"],
            }
        return point

    async def _copy(self, text: str) -> None:
        pass  # never the real clipboard

    @asynccontextmanager
    async def _connect(self, config):
        self._variant.config(config)
        async with self._real_connect(config) as session:
            yield _Session(session, self._variant, self._note)

    def _note(self, message: types.LiveServerMessage) -> None:
        if message.usage_metadata:
            self._usage = message.usage_metadata
        for call in (message.tool_call and message.tool_call.function_calls) or []:
            self._tools.append(call.name)
            if call.name == "click" and self._called is None:
                self._called = time.monotonic() - self._asked
        if message.server_content and message.server_content.turn_complete:
            self._turn_over.set()

    def _pressed(self, x: float, y: float) -> None:
        if self._result is None and self._asked:
            self._result = judge(*self._screens[self._step], x, y)
            self._go_on()

    def _go_on(self) -> None:
        """Show the next screen."""
        if self._step + 1 == len(self._screens):
            return
        after = self._pictures[self._step + 1]
        if self._late[self._step + 1]:
            self._shown = self._loadings[self._step]
            asyncio.get_running_loop().call_later(_LOADING, self._show, after)
        else:
            self._show(after)

    def _show(self, shown: Picture) -> None:
        self._shown = shown

    async def _emit(self, event) -> None:
        if isinstance(event, bytes):
            return
        if event["type"] == "status" and event["state"] == "connected":
            self._connected.set()
        elif event["type"] == "status" and event["state"] == "error":
            self._failed = str(event["detail"])
            self._connected.set()
            self._turn_over.set()

    async def _stream(self) -> None:
        while True:
            self._bridge.overview(self._shown.overview)
            await self._bridge.frame(self._shown.jpeg)
            await asyncio.sleep(_FRAME_EVERY)

    async def _ask(self) -> dict:
        while self._bridge.may_be_the_model():
            await asyncio.sleep(0.1)
        await asyncio.sleep(_LOOK)
        _, target = self._screens[self._step]
        self._turn_over.clear()
        self._result = self._called = self._usage = self._looked = None
        self._tools = []
        self._asked = time.monotonic()
        await self._bridge.text(target.asked[self._language])
        try:
            await asyncio.wait_for(self._turn_over.wait(), _TURN_SECONDS)
        except TimeoutError:
            pass
        if self._result is None:
            self._go_on()
        usage = self._usage
        return (
            {
                "kind": target.kind,
                "step": self._step,
                "late": self._late[self._step],
                "asked": target.asked[self._language],
                "seconds": self._called and round(self._called, 2),
                "tools": self._tools,
                "prompt": usage and usage.prompt_token_count,
                "response": usage and usage.response_token_count,
            }
            | (self._looked or {})
            | (self._result or {"hit": False})
        )

    async def execute(self) -> dict:
        found = []
        tasks = [asyncio.create_task(self._bridge.run()), asyncio.create_task(self._stream())]
        try:
            await asyncio.wait_for(self._connected.wait(), _CONNECT_SECONDS)
            self._guard.arm()
            for step in range(len(self._screens)):
                self._step = step
                asked = await self._ask()
                if self._failed is not None:
                    break
                found.append(asked)
        except TimeoutError:
            self._failed = "not connected in time"
        finally:
            await self._bridge.close()
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
        return {"asked": found} | ({"failed": self._failed} if self._failed is not None else {})


async def run(
    connect, aim, close_aim, variants: list[str], seeds: range, out: Path, at_once: int
) -> bool:
    """Every variant on the same screens. A session that fails ends the run."""
    turns, failed = asyncio.Semaphore(at_once), asyncio.Event()
    done = {(line["variant"], line["seed"]) for line in _read(out) if "failed" not in line}

    async def one(variant: str, seed: int) -> None:
        async with turns:
            if failed.is_set() or (variant, seed) in done:
                return
            result = {"variant": variant, "seed": seed} | await Trial(
                connect, close_aim if VARIANTS[variant].close_up_only else aim, variant, seed
            ).execute()
            with out.open("a") as file:
                file.write(json.dumps(result, ensure_ascii=False) + "\n")
            hits = sum(asked["hit"] for asked in result["asked"])
            print(
                variant,
                seed,
                f"{hits}/{len(result['asked'])}",
                result.get("failed", ""),
                flush=True,
            )
            if "failed" in result:
                failed.set()

    await asyncio.gather(*(one(variant, seed) for seed in seeds for variant in variants))
    return not failed.is_set()


def sign_test(better: int, worse: int) -> float:
    """How likely it is that chance alone splits the pairs so unevenly, or more so."""
    n = better + worse
    return min(1.0, 2 * sum(comb(n, k) for k in range(min(better, worse) + 1)) / 2**n)


def _read(path: Path) -> list[dict]:
    return [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []


def report(lines: list[dict]) -> str:
    by_variant: dict[str, dict] = defaultdict(dict)
    for line in lines:
        if "failed" in line:
            continue
        for asked in line["asked"]:
            by_variant[line["variant"]][line["seed"], asked["step"]] = asked
    names = list(by_variant)
    rows = [["", *names]]

    def row(label: str, chosen: Callable[[dict], bool]) -> None:
        cells = [label]
        for name in names:
            found = [asked for asked in by_variant[name].values() if chosen(asked)]
            cells.append(f"{sum(asked['hit'] for asked in found)}/{len(found)}")
        rows.append(cells)

    for kind in KINDS:
        row(kind, lambda asked, kind=kind: asked["kind"] == kind)
    row("first screen", lambda asked: asked["step"] == 0)
    row("shown in the answer", lambda asked: asked["step"] > 0 and not asked["late"])
    row("came later", lambda asked: asked["step"] > 0 and asked["late"])
    row("all", lambda asked: True)

    def tell(label: str, value: Callable[[list[dict]], object]) -> None:
        rows.append([label, *(str(value(list(by_variant[name].values()))) for name in names)])

    def median(field: str) -> Callable[[list[dict]], object]:
        return lambda found: statistics.median([a[field] for a in found if a.get(field)] or [0])

    tell("another button", lambda found: sum(asked.get("other", False) for asked in found))
    tell("no click", lambda found: sum("dx" not in asked for asked in found))
    tell("seconds to the call", median("seconds"))
    tell("seconds of a 2nd look", median("look_seconds"))
    tell(
        "2nd look unanswered",
        lambda f: sum(a.get("look_found") is False and not a.get("look_doubt") for a in f),
    )
    tell("2nd look disagreed", lambda f: sum(a.get("look_doubt", False) for a in f))
    tell("right before it", lambda found: sum(asked.get("first_hit", False) for asked in found))
    tell(  # a wrong press: "dx" is there only if something was clicked
        "right, then wrong",
        lambda f: sum(bool(a.get("first_hit")) and "dx" in a and not a["hit"] for a in f),
    )
    tell("tokens of an answer", median("response"))
    last = SCREENS - 1
    tell("context at the end", lambda f: median("prompt")([a for a in f if a["step"] == last]))
    base = by_variant[names[0]] if names else {}
    for name in names[1:]:
        shared = [
            (base[k]["hit"], by_variant[name][k]["hit"]) for k in by_variant[name] if k in base
        ]
        better, worse = shared.count((False, True)), shared.count((True, False))
        chance = sign_test(better, worse)
        rows.append([f"{name}: {better} better, {worse} worse than {names[0]}, p = {chance:.3f}"])
    return "\n".join(f"{cells[0]:<24}" + "".join(f"{c:>12}" for c in cells[1:]) for cells in rows)


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(
        allow_abbrev=False,  # or "--yes" would do as consent
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument(_FLAG, action="store_true", dest="agreed", help="needed to run")
    parser.add_argument("--variant", action="append", choices=VARIANTS, help="default: app")
    parser.add_argument("--first", type=int, default=0, help="the first seed")
    parser.add_argument("--sessions", type=int, default=4, help="of each variant")
    parser.add_argument("--at-once", type=int, default=2, help="sessions at the same time")
    parser.add_argument("--out", type=Path, default=Path("icons.jsonl"))
    parser.add_argument("--report", type=Path, help="only compare what is in this file")
    options = parser.parse_args(argv)
    if options.report:
        print(report(_read(options.report)))
        return
    if not options.agreed:
        parser.error(f"this uses API quota; add {_FLAG} if you agree")
    settings = load_settings(os.environ, _ROOT / ".env")
    connect, aim = gemini_connect(settings), gemini_aim(settings)
    seeds = range(options.first, options.first + options.sessions)
    variants = options.variant or ["app"]
    close_aim = gemini_aim(settings, whole_screen=False)
    good = asyncio.run(run(connect, aim, close_aim, variants, seeds, options.out, options.at_once))
    print(report(_read(options.out)))
    sys.exit(not good)


if __name__ == "__main__":
    main()
