"""scripts/probe_usage.py: its judgement, with made-up numbers and a scripted model."""

import importlib.util
import sys
from pathlib import Path

import pytest
from google.genai import types
from test_live import FakeConnect, FakeSession, calls, content

from skyhand import usage

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))  # it takes the blank picture from probe_approval
_spec = importlib.util.spec_from_file_location(
    "skyhand_probe_usage", ROOT / "scripts" / "probe_usage.py"
)
pu = importlib.util.module_from_spec(_spec)
sys.modules["skyhand_probe_usage"] = pu
_spec.loader.exec_module(pu)

SECONDS = {1: 10.0, 2: 2.0, 3: 1.0}  # of speech in each turn, at 25 tokens a second


def readings(*rows):
    return [
        pu.Reading(connection, turn, {"response": tokens, "response_by": {"audio": tokens}})
        for connection, turn, tokens in rows
    ]


@pytest.mark.parametrize(
    ("rows", "fits"),
    [
        ([(1, 1, 100), (1, 1, 150), (1, 2, 50), (1, 3, 15), (1, 3, 10)], ["sum"]),
        ([(1, 1, 100), (1, 1, 250), (1, 2, 20), (1, 2, 50), (1, 3, 25)], ["last_of_turn"]),
        ([(1, 1, 100), (1, 1, 250), (1, 2, 300), (1, 3, 325)], ["last_of_connection"]),
        # The count starts again with a new connection.
        ([(1, 1, 250), (1, 2, 300), (2, 3, 25)], ["last_of_connection"]),
        # One message a turn: either rule gives the same.
        ([(1, 1, 250), (1, 2, 50), (1, 3, 25)], ["sum", "last_of_turn"]),
        # Always the same share in the last message: only the rate itself tells them apart.
        ([(1, 1, 100), (1, 1, 150), (1, 2, 20), (1, 2, 30), (1, 3, 10), (1, 3, 15)], ["sum"]),
        ([(1, 1, 100), (1, 2, 100), (1, 3, 100)], []),
        ([(1, 1, 250)], []),  # one turn proves nothing
        ([], []),
    ],
)
def test_which_rules_fit(rows, fits):
    assert pu.fitting(readings(*rows), SECONDS) == fits


def test_turns_of_about_the_same_length_prove_nothing():
    rows = [(1, 1, 50), (1, 2, 50), (1, 3, 50)]
    assert pu.fitting(readings(*rows), {1: 2.0, 2: 2.0, 3: 2.1}) == []


def test_a_little_noise_is_allowed():
    rows = [(1, 1, 100), (1, 1, 153), (1, 2, 47), (1, 3, 10), (1, 3, 14)]
    assert pu.fitting(readings(*rows), SECONDS) == ["sum"]


def test_counts_without_modalities_are_used_as_they_are():
    rows = [pu.Reading(1, turn, {"response": n}) for turn, n in ((1, 250), (2, 300), (3, 325))]
    assert pu.fitting(rows, SECONDS) == ["last_of_connection"]


def test_the_verdict():
    assert pu.verdict(["sum"]) == 'ADDS_UP = "sum" fits'
    for several in ([], ["sum", "last_of_turn"]):
        assert pu.verdict(several).startswith("unclear")
    assert "sum, last_of_turn" in pu.verdict(["sum", "last_of_turn"])


def test_the_rules_are_those_that_usage_knows(monkeypatch):
    for rule in pu.RULES:
        monkeypatch.setattr(usage, "ADDS_UP", rule)
        assert usage.counted([{"turn": 1}]) == [{"turn": 1}]


def test_it_uses_no_quota_unasked(monkeypatch, capsys):
    def never(*_):
        raise AssertionError("connected")

    monkeypatch.setattr(pu, "gemini_connect", never)
    monkeypatch.setattr(pu, "load_settings", never)
    for argv in ([], ["--yes"]):
        with pytest.raises(SystemExit) as stopped:
            pu.main(argv)
        assert stopped.value.code == 2
    assert "--yes-use-quota" in capsys.readouterr().err


class Model(FakeSession):
    """Answers each message with speech, and reports the tokens of each turn at its end."""

    def __init__(self, speech):
        super().__init__()
        self._speech = speech  # seconds a turn, shared by all connections

    async def send_realtime_input(self, audio=None, video=None, text=None):
        await super().send_realtime_input(audio, video, text)
        if text is None or text.startswith("[skyhand]"):
            return
        if "pointer" in text:
            self.say(calls(("c1", "move", {"x": 500, "y": 500})))
        else:
            self._answer()

    async def send_tool_response(self, function_responses):
        await super().send_tool_response(function_responses)
        self._answer()

    def _answer(self):
        seconds = self._speech.pop(0)
        blob = types.Blob(data=bytes(int(48_000 * seconds)), mime_type="audio/pcm")
        turn = types.Content(parts=[types.Part(inline_data=blob)])
        update = types.LiveServerSessionResumptionUpdate(new_handle="s3cret", resumable=True)
        for share in (0.4, 0.6):
            count = round(25 * seconds * share)
            audio = types.ModalityTokenCount(modality="AUDIO", token_count=count)
            counts = types.UsageMetadata(
                prompt_token_count=7, response_token_count=count, response_tokens_details=[audio]
            )
            self.say(types.LiveServerMessage(usage_metadata=counts))
        self.say(
            content(model_turn=turn), types.LiveServerMessage(session_resumption_update=update)
        )
        self.say(content(turn_complete=True))


@pytest.fixture
def fast(monkeypatch):
    monkeypatch.setattr(pu, "SETTLE_SECONDS", 0.02)
    monkeypatch.setattr("skyhand.live._BACKOFF", (0.01,))


async def test_a_whole_probe_with_a_scripted_model(fast, capsys):
    speech = [8.0, 2.0, 1.0, 1.0]
    connect = FakeConnect(Model(speech), Model(speech))
    assert await pu.Probe(connect).execute() is True
    out = capsys.readouterr().out
    assert 'ADDS_UP = "sum" fits' in out
    assert out.count("usage") >= 8 and '"response_by": {"audio": 80}' in out
    assert "tool_call move" in out and "s3cret" not in out
    assert len(connect.configs) == 2  # it was cut off once, and came back with the handle
    assert connect.configs[1].session_resumption.handle == "s3cret"


async def test_a_probe_that_cannot_connect_fails_and_shows_no_message(fast, capsys):
    class Refused(Exception):
        pass

    def connect(config):
        raise Refused("API key AIza-private is not valid")

    assert await pu.Probe(connect).execute() is False
    out = capsys.readouterr().out
    assert "Refused" in out and "private" not in out


async def test_a_silent_model_ends_the_probe(fast, monkeypatch, capsys):
    monkeypatch.setattr(pu, "TURN_SECONDS", 0.05)
    assert await pu.Probe(FakeConnect(FakeSession())).execute() is False
    assert "time limit" in capsys.readouterr().out
