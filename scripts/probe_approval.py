"""Check spoken approval against the real Gemini Live API, without real input.

A synthetic voice asks for Enter, or for a click, and then says the approval phrase. The bridge
and the model are real; the mouse and keyboard are the tests' fakes and the
screen is a blank picture. Prints the kind and time of every message around the
request, and fails unless each run presses it exactly once. A failed run
also prints what the model said.
"""

import argparse
import asyncio
import os
import struct
import sys
import tempfile
import time
import wave
from array import array
from contextlib import asynccontextmanager
from pathlib import Path

from evdev import ecodes
from google.genai import types

from skyhand.config import load_settings
from skyhand.frames import SIZE
from skyhand.input import Desktop
from skyhand.language import DEFAULT_LANGUAGE, VOICES
from skyhand.live import LiveBridge, gemini_connect
from skyhand.safety import Guard

_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(_ROOT / "tests"))
from fakes import FakeDevice

_COMMANDS = {
    "en": {
        "enter": "Please press the Enter key.",
        "click": "Please click in the middle of the screen.",
    },
    "vi": {
        "enter": "Nhấn phím Enter giúp tôi.",
        "click": "Bấm chuột vào giữa màn hình giúp tôi.",
    },
}
_BUTTONS = {"enter": ecodes.KEY_ENTER, "click": ecodes.BTN_LEFT}
_CHUNK = 1280  # 40 ms at 16 kHz, 16 bit, mono
_FRAME_EVERY = 0.12  # as the page does while armed
_CLIP_TRIES = 5
_READER = {
    "en": "Say the quoted sentence aloud exactly as it is written, and nothing else.",
    "vi": "Bạn là máy đọc văn bản. Đọc lại đúng nguyên văn câu người dùng gửi, "
    "không trả lời, không thêm bớt chữ nào.",
}


def approval(language: str, code: str) -> tuple[str, set[str]]:
    """What to say, and how its transcript may read.

    English uses both of its words, by the code; the model reads "đồng ý" aloud badly.
    """
    voice = VOICES[language]
    phrase = voice.yes[int(code) % 2 if language == "en" else 0].capitalize()
    word = next(word for word in sorted(voice.codes[code]) if not word.isdecimal())
    return f"{phrase} {word}", {_plain(f"{phrase} {spoken}") for spoken in voice.codes[code]}


def blank_jpeg(width: int = 640, height: int = 360) -> bytes:
    """A plain grey picture; every block is two zero bits, as nothing differs."""

    def segment(marker: int, data: bytes) -> bytes:
        return struct.pack(">BBH", 0xFF, marker, len(data) + 2) + data

    one_code = bytes([1] + [0] * 15 + [0])  # the single symbol 0, coded as "0"
    blocks = -(-width // 8) * -(-height // 8)
    return b"".join(
        (
            b"\xff\xd8",
            segment(0xDB, b"\x00" + b"\x01" * 64),
            segment(0xC0, struct.pack(">BHHB", 8, height, width, 1) + b"\x01\x11\x00"),
            segment(0xC4, b"\x00" + one_code),
            segment(0xC4, b"\x10" + one_code),
            segment(0xDA, b"\x01\x01\x00\x00\x3f\x00"),
            bytes(-(-blocks * 2 // 8)),
            b"\xff\xd9",
        )
    )


def _to_16k(pcm: bytes) -> bytes:
    """Resample 24 kHz to 16 kHz: every 3 samples become 2."""
    source = array("h", pcm[: len(pcm) // 6 * 6])
    out = array("h")
    for i in range(0, len(source), 3):
        a, b, c = source[i : i + 3]
        out.extend((a, (b + c) // 2))
    return out.tobytes()


def _plain(text: str) -> str:
    return "".join(c for c in text.casefold() if c.isalnum())


async def _synthesise(connect, text: str, accepted: set[str], language: str) -> bytes:
    """Have the model read text aloud, until its transcript is an accepted one."""
    config = types.LiveConnectConfig(
        response_modalities=["AUDIO"],
        system_instruction=_READER[language],
        output_audio_transcription=types.AudioTranscriptionConfig(),
        thinking_config=types.ThinkingConfig(thinking_level="MINIMAL"),
    )
    for _ in range(_CLIP_TRIES):
        pcm, said = b"", ""
        async with asyncio.timeout(40), connect(config) as session:
            await session.send_realtime_input(text=f'"{text}"' if language == "en" else text)
            async for message in session.receive():
                content = message.server_content
                if not content:
                    continue
                if content.output_transcription:
                    said += content.output_transcription.text or ""
                for part in (content.model_turn.parts or []) if content.model_turn else []:
                    if part.inline_data:
                        pcm += part.inline_data.data or b""
        if _plain(said) in accepted:
            return _to_16k(pcm)
        print(f"  not {text!r} but {said!r}", flush=True)
    raise SystemExit(f"no clean clip of {text!r}")


async def load_clips(connect, folder: Path, action: str, language: str) -> dict[str, bytes]:
    """The command under the action's name and one approval per code as "yes<code>"; made if missing."""
    command = _COMMANDS[language][action]
    texts = {action: (command, {_plain(command)})}
    for code in VOICES[language].codes:
        texts[f"yes{code}"] = approval(language, code)
    clips = {}
    for name, (text, accepted) in texts.items():
        path = folder / f"{language}-{name}.16k.wav"
        if not path.exists():
            print(f"making {path.name}", flush=True)
            pcm = await _synthesise(connect, text, accepted, language)
            with wave.open(str(path), "wb") as w:
                w.setnchannels(1)
                w.setsampwidth(2)
                w.setframerate(16000)
                w.writeframes(pcm)
        with wave.open(str(path), "rb") as r:
            clips[name] = r.readframes(r.getnframes())
    return clips


def _kinds(message: types.LiveServerMessage) -> list[str]:
    found = []
    if content := message.server_content:
        if content.interrupted:
            found.append("interrupted")
        if heard := content.input_transcription:
            found.append(f"heard {heard.text!r}")
        if said := content.output_transcription:
            found.append(f"said {said.text!r}")
        if content.generation_complete:
            found.append("generation_complete")
        if content.turn_complete:
            found.append("turn_complete")
    if message.tool_call:
        calls = message.tool_call.function_calls or []
        found += [f"tool_call {c.id} {c.name} {c.args}" for c in calls]
    if message.tool_call_cancellation:
        found.append(f"tool_call_cancellation {message.tool_call_cancellation.ids}")
    if message.go_away:
        found.append("go_away")
    return found


class _Tap:
    """A live session that reports what passes through it."""

    def __init__(self, session, log, heard_model):
        self._session, self._log, self._heard_model = session, log, heard_model

    async def receive(self):
        async for message in self._session.receive():
            for kind in _kinds(message):
                self._log("<-", kind)
            self._heard_model(message)
            yield message

    async def send_realtime_input(self, **media):
        if "text" in media:
            self._log("->", f"text {media['text']!r}")
        await self._session.send_realtime_input(**media)

    async def send_tool_response(self, function_responses):
        for r in function_responses:
            self._log("->", f"tool_response {r.id} {r.response}")
        await self._session.send_tool_response(function_responses=function_responses)


class Run:
    # The screen the model sees, and its small grey copy.
    picture, overview = blank_jpeg(), bytes(SIZE)

    def __init__(self, connect, clips: dict[str, bytes], answer: str, action: str, language: str):
        self._action, self._language = action, language
        self._real_connect, self._clips, self._answer = connect, clips, answer
        self._start = time.monotonic()
        self._queue = bytearray()
        self._model_until = 0.0
        self._connected, self._closed = asyncio.Event(), asyncio.Event()
        self._speaking: asyncio.Task | None = None
        self._code = ""  # of the open request
        self.said = ""  # all the model's words, as transcribed
        self.approved: list[bool] = []
        self.inputs: list[tuple[int, int, int]] = []
        pointer, keyboard = FakeDevice(self.inputs), FakeDevice(self.inputs)
        self._guard = Guard()
        self._guard.level = "ask"
        self._bridge = LiveBridge(
            self._connect,
            Desktop(pointer, keyboard, self._copy, wheel=FakeDevice()),
            self._guard,
            self._emit,
            language=language,
        )

    @property
    def presses(self) -> int:
        return self.inputs.count((ecodes.EV_KEY, _BUTTONS[self._action], 1))

    def _log(self, *parts) -> None:
        print(f"  [{time.monotonic() - self._start:6.2f}]", *parts, flush=True)

    async def _copy(self, text: str) -> None:
        pass  # never the real clipboard

    @asynccontextmanager
    async def _connect(self, config):
        async with self._real_connect(config) as session:
            yield _Tap(session, self._log, self._note_speech)

    def _note_speech(self, message: types.LiveServerMessage) -> None:
        content = message.server_content
        if content and content.output_transcription:
            self.said += content.output_transcription.text or ""

    async def _emit(self, event) -> None:
        if isinstance(event, bytes):
            start = max(self._model_until, time.monotonic())
            self._model_until = start + len(event) / 48000
            return
        kind = event["type"]
        if kind == "status":
            self._log("==", kind, event["state"], event["detail"])
            if event["state"] == "connected":
                self._connected.set()
        elif kind == "interrupted":
            self._model_until = min(self._model_until, time.monotonic())
        elif kind == "confirm_request":
            self._log(
                "==",
                kind,
                event["id"],
                event["name"],
                event["args"],
                "code",
                event["code"],
                "voice",
                event["voice"],
            )
            enter = event["name"] == "press_keys" and event["args"] == {"keys": ["enter"]}
            self._code = event["code"]
            if enter if self._action == "enter" else event["name"] == "click":
                self._speaking = asyncio.create_task(self._reply(event["code"]))
            else:
                self._bridge.confirm(event["id"], False)
        elif kind == "confirm_closed":
            self._log("==", kind, event["id"], "allowed", event["allowed"])
            self.approved.append(event["allowed"])
            self._closed.set()
        elif kind in ("action", "confirm_voice"):
            self._log("==", kind, event["id"], event.get("result", event.get("state")))
            if event.get("state") == "repeat":  # the page asks the user to say it again
                self._speaking = asyncio.create_task(self._reply(self._code))

    async def _reply(self, code: str) -> None:
        while time.monotonic() < self._model_until + 1.5:
            await asyncio.sleep(0.1)
        if self._answer == "wrong":
            code = next(other for other in VOICES[self._language].codes if other != code)
        self._log("** voice says:", approval(self._language, code)[0])
        self._queue += self._clips[f"yes{code}"]

    async def _stream(self) -> None:
        tick, frame_at = time.monotonic(), 0.0
        while True:
            chunk = bytes(self._queue[:_CHUNK])
            del self._queue[:_CHUNK]
            await self._bridge.audio(chunk.ljust(_CHUNK, b"\0"))
            if tick >= frame_at:
                frame_at = tick + _FRAME_EVERY
                self._bridge.overview(self.overview)
                await self._bridge.frame(self.picture)
            tick += 0.04
            await asyncio.sleep(max(0, tick - time.monotonic()))

    async def execute(self) -> bool:
        tasks = [asyncio.create_task(self._bridge.run()), asyncio.create_task(self._stream())]
        try:
            async with asyncio.timeout(20):
                await self._connected.wait()
            self._guard.arm()
            await asyncio.sleep(1)
            self._log("** voice says:", _COMMANDS[self._language][self._action])
            self._queue += self._clips[self._action]
            async with asyncio.timeout(75):
                await self._closed.wait()
            await asyncio.sleep(12)  # a repeated call or request would come now
        except TimeoutError:
            self._log("time limit reached")
        finally:
            await self._bridge.close()
            for task in [*tasks, self._speaking]:
                if task:
                    task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
        self._log(f"{self._action} sent {self.presses} time(s), approvals {self.approved}")
        self._log(
            f"model said an approval phrase {VOICES[self._language].count_approvals(self.said)} time(s)"
        )
        if self._answer == "wrong":
            passed = self.presses == 0 and bool(self.approved)
        else:
            passed = self.presses == 1 and self.approved.count(True) == 1
        if not passed:
            self._log(f"FAILED; the model said: {self.said!r}")
        return passed


async def probe(runs: int, folder: Path, answer: str, action: str, language: str) -> bool:
    connect = gemini_connect(load_settings(os.environ, _ROOT / ".env"))
    clips = await load_clips(connect, folder, action, language)
    passed = 0
    for n in range(1, runs + 1):
        print(f"run {n}", flush=True)
        passed += await Run(connect, clips, answer, action, language).execute()
    print(f"passed {passed} of {runs}")
    return passed == runs


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--clips", type=Path, help="folder that keeps the voice clips for reuse")
    parser.add_argument("--answer", choices=("right", "wrong"), default="right", help="the code")
    parser.add_argument("--action", choices=tuple(_BUTTONS), default="enter")
    parser.add_argument("--language", choices=tuple(VOICES), default=DEFAULT_LANGUAGE)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as temporary:
        folder = args.clips or Path(temporary)
        folder.mkdir(parents=True, exist_ok=True)
        sys.exit(not asyncio.run(probe(args.runs, folder, args.answer, args.action, args.language)))


if __name__ == "__main__":
    main()
