"""Find out how the token counts of the real Gemini Live API add up.

The API sends usage messages now and then, and its documentation does not say whether to
add them or to take the last one. This asks for turns of very different length, prints every count
as it comes, and says which value of ADDS_UP in src/skyhand/usage.py fits.

The bridge and the model are real, and it uses API quota, so it only runs with
--yes-use-quota. The mouse and keyboard are the tests' fakes, the screen is a blank picture, and
the connection is cut once on purpose. Neither the key nor the resumption handle is printed.

How it judges: the tokens of a spoken answer grow with its length, which is known from the
audio. Under the right rule, every turn has about the same number of tokens a second. That
is measured on the answers only; look at the prompt counts yourself.
"""

import argparse
import asyncio
import json
import os
import sys
import time
from collections import defaultdict
from contextlib import asynccontextmanager
from dataclasses import dataclass
from pathlib import Path

from google.genai import types
from probe_approval import blank_jpeg

from skyhand.config import load_settings
from skyhand.frames import SIZE
from skyhand.input import Desktop
from skyhand.live import LiveBridge, gemini_connect
from skyhand.safety import Guard
from skyhand.usage import from_gemini

_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(_ROOT / "tests"))
from fakes import FakeDevice

_FLAG = "--yes-use-quota"
RULES = ("sum", "last_of_turn", "last_of_connection")
# From long to short: a count that never falls between turns is one for the connection.
_MESSAGES = (
    "Count aloud from one to thirty, slowly.",
    "Move the pointer to the middle of the screen, then say in one sentence what you did.",
    "Say only the word yes.",
)
_AFTER_THE_CUT = "Say the days of the week."
CONNECT_SECONDS = 20
TURN_SECONDS = 90
SETTLE_SECONDS = 4.0  # for a count that comes after its turn
_FRAME_EVERY = 0.12  # as the page does while armed
_BYTES_PER_SECOND = 48_000  # the model's audio
_SAME = 1.35  # the most that tokens a second may differ between turns
_RATE = 25  # tokens a second: the prices of audio output per minute and per token give it
_CLEARLY_LONGER = 1.5  # how much the turns' lengths must differ, to prove anything
_SHORTEST = 0.3  # seconds of speech that can be measured


@dataclass
class Reading:
    """One usage message."""

    connection: int
    turn: int
    counts: dict  # as from_gemini gives them


def fitting(readings: list[Reading], seconds: dict[int, float]) -> list[str]:
    """The rules under which each turn's answer has about the same tokens a second.

    If that leaves several, the documented rate decides, where it can.
    """
    rates = {rule: _rates(_by_turn(readings, rule), seconds) for rule in RULES}
    fit = [rule for rule, its in rates.items() if its and max(its) <= _SAME * min(its)]
    near = [
        rule for rule in fit if all(_RATE / _SAME <= rate <= _RATE * _SAME for rate in rates[rule])
    ]
    return near if len(fit) > 1 and near else fit


def _rates(tokens: dict[int, int] | None, seconds: dict[int, float]) -> list[float]:
    """Tokens a second in each turn; empty if they rule it out or cannot prove anything."""
    turns = [turn for turn in tokens or {} if seconds.get(turn, 0) >= _SHORTEST]
    lengths = [seconds[turn] for turn in turns]
    if len(turns) < 2 or max(lengths) < _CLEARLY_LONGER * min(lengths):
        return []
    rates = [tokens[turn] / seconds[turn] for turn in turns]
    return rates if min(rates) > 0 else []


def _by_turn(readings: list[Reading], rule: str) -> dict[int, int] | None:
    """The answer's tokens in each turn, or None if the counts rule this out."""
    found: dict[int, int] = defaultdict(int)
    before: dict[tuple, int] = defaultdict(int)  # the running count
    for reading in readings:
        counts = reading.counts
        tokens = counts.get("response_by", {}).get("audio", counts.get("response"))
        if tokens is None:
            continue
        if rule == "sum":
            found[reading.turn] += tokens
            continue
        count = (reading.connection, reading.turn if rule == "last_of_turn" else None)
        if tokens < before[count]:
            return None  # a running count never falls
        found[reading.turn] += tokens - before[count]
        before[count] = tokens
    return dict(found)


def verdict(rules: list[str]) -> str:
    if len(rules) == 1:
        return f'ADDS_UP = "{rules[0]}" fits'
    if rules:
        return f"unclear: {', '.join(rules)} fit equally well"
    return "unclear: no rule fits"


def _kinds(message: types.LiveServerMessage) -> list[str]:
    """What else is in a message, without a resumption handle."""
    found = []
    if content := message.server_content:
        found += [
            name
            for name in ("interrupted", "generation_complete", "turn_complete")
            if getattr(content, name)
        ]
        if content.output_transcription:
            found.append(f"said {content.output_transcription.text!r}")
    if message.tool_call:
        found += [f"tool_call {call.name}" for call in message.tool_call.function_calls or []]
    if message.go_away:
        found.append("go_away")
    return found


class _Tap:
    """A live session that shows what it receives, and can be cut off."""

    def __init__(self, session, on_message):
        self._session, self._on_message = session, on_message
        self._cut = asyncio.Event()

    def cut(self) -> None:
        self._cut.set()

    async def receive(self):
        messages = aiter(self._session.receive())
        cut = asyncio.create_task(self._cut.wait())
        try:
            while True:
                coming = asyncio.ensure_future(anext(messages, None))
                try:
                    await asyncio.wait([coming, cut], return_when=asyncio.FIRST_COMPLETED)
                    if self._cut.is_set():
                        raise ConnectionError("cut on purpose")
                    message = coming.result()
                finally:
                    if not coming.done():
                        coming.cancel()
                        await asyncio.wait([coming])
                if message is None:
                    return
                self._on_message(message)
                yield message
        finally:
            cut.cancel()

    async def send_realtime_input(self, **media):
        await self._session.send_realtime_input(**media)

    async def send_tool_response(self, function_responses):
        await self._session.send_tool_response(function_responses=function_responses)


class Probe:
    def __init__(self, connect):
        self._real_connect = connect
        self._start = time.monotonic()
        self._connection = self._turn = 0
        self._tap: _Tap | None = None
        self._connected, self._failed = asyncio.Event(), asyncio.Event()
        self._turn_over = asyncio.Event()
        self._readings: list[Reading] = []
        self._seconds: dict[int, float] = defaultdict(float)  # turn -> speech
        self._guard = Guard()
        self._bridge = LiveBridge(
            self._connect,
            Desktop(FakeDevice(), FakeDevice(), self._copy, wheel=FakeDevice()),
            self._guard,
            self._emit,
        )

    def _log(self, *parts) -> None:
        print(f"[{time.monotonic() - self._start:6.2f}] turn {self._turn}", *parts, flush=True)

    async def _copy(self, text: str) -> None:
        pass  # never the real clipboard

    @asynccontextmanager
    async def _connect(self, config):
        async with self._real_connect(config) as session:
            self._connection += 1
            self._tap = _Tap(session, self._note)
            yield self._tap

    def _note(self, message: types.LiveServerMessage) -> None:
        content = message.server_content
        if content and content.model_turn:
            for part in content.model_turn.parts or []:
                if part.inline_data and part.inline_data.data:
                    size = len(part.inline_data.data)
                    self._seconds[self._turn] += size / _BYTES_PER_SECOND
        for kind in _kinds(message):
            self._log(kind)
        if message.usage_metadata:
            counts = from_gemini(message.usage_metadata)
            self._readings.append(Reading(self._connection, self._turn, counts))
            self._log(f"connection {self._connection} usage", json.dumps(counts))
        if content and content.turn_complete:
            self._turn_over.set()

    async def _emit(self, event) -> None:
        if isinstance(event, bytes):
            return
        if event["type"] == "status":
            self._log("status", event["state"], event["detail"])  # never holds the message
            if event["state"] == "connected":
                self._connected.set()
            elif event["state"] == "error":
                self._failed.set()
        elif event["type"] == "confirm_request":  # nothing here needs one
            self._bridge.confirm(event["id"], False)

    async def _stream(self) -> None:
        picture, overview = blank_jpeg(), bytes(SIZE)
        while True:
            self._bridge.overview(overview)
            await self._bridge.frame(picture)
            await asyncio.sleep(_FRAME_EVERY)

    async def _wait(self, event: asyncio.Event, seconds: float) -> None:
        """Wait for it; raises if the session has failed for good or it takes too long."""
        waiting = [asyncio.create_task(e.wait()) for e in (event, self._failed)]
        try:
            await asyncio.wait(waiting, timeout=seconds, return_when=asyncio.FIRST_COMPLETED)
        finally:
            for task in waiting:
                task.cancel()
        if self._failed.is_set():
            raise ConnectionError
        if not event.is_set():
            raise TimeoutError

    async def _ask(self, text: str) -> None:
        self._turn += 1
        self._turn_over.clear()
        self._log("we write:", repr(text))
        # The bridge takes no message right after an action: it might be the model's.
        while self._bridge.may_be_the_model():
            await asyncio.sleep(0.1)
        await self._bridge.text(text)
        await self._wait(self._turn_over, TURN_SECONDS)
        await asyncio.sleep(SETTLE_SECONDS)

    async def _measure(self) -> None:
        await self._wait(self._connected, CONNECT_SECONDS)
        self._guard.arm()
        await asyncio.sleep(SETTLE_SECONDS)  # for the first picture to go
        for text in _MESSAGES:
            await self._ask(text)
        self._log("we cut the connection")
        self._connected.clear()
        self._tap.cut()
        await self._wait(self._connected, CONNECT_SECONDS)
        await asyncio.sleep(SETTLE_SECONDS)
        await self._ask(_AFTER_THE_CUT)

    async def execute(self) -> bool:
        """Whether the probe went through; its verdict may still be that it is unclear."""
        tasks = [asyncio.create_task(self._bridge.run()), asyncio.create_task(self._stream())]
        whole = False
        try:
            await self._measure()
            whole = True
        except TimeoutError:
            self._log("time limit reached")
        except ConnectionError:
            self._log("the session has failed")
        finally:
            await self._bridge.close()
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
        self._report()
        return whole

    def _report(self) -> None:
        print("\nTokens of the answers by turn, under each rule:")
        for rule in RULES:
            print(f"  {rule}: {_by_turn(self._readings, rule) or 'ruled out, or no counts'}")
        print(f"Seconds of speech: { {t: round(s, 1) for t, s in self._seconds.items()} }")
        print(verdict(fitting(self._readings, self._seconds)))


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(
        allow_abbrev=False,  # or "--yes" would do as consent
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument(_FLAG, action="store_true", dest="agreed", help="needed to run")
    if not parser.parse_args(argv).agreed:
        parser.error(f"this uses API quota; add {_FLAG} if you agree")
    connect = gemini_connect(load_settings(os.environ, _ROOT / ".env"))
    sys.exit(not asyncio.run(Probe(connect).execute()))


if __name__ == "__main__":
    main()
