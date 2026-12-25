"""Token counts as Gemini reports them, and what they cost."""

import pytest
from google.genai import types

from skyhand import usage

MODEL = "gemini-4-live"
MILLION = 1_000_000


def tokens(**counts):
    return [types.ModalityTokenCount(modality=m.upper(), token_count=n) for m, n in counts.items()]


@pytest.fixture
def adds_up(monkeypatch):
    return lambda how: monkeypatch.setattr(usage, "ADDS_UP", how)


def test_every_count_is_read():
    metadata = types.UsageMetadata(
        prompt_token_count=30,
        cached_content_token_count=5,
        response_token_count=9,
        tool_use_prompt_token_count=4,
        thoughts_token_count=2,
        total_token_count=45,
        prompt_tokens_details=tokens(text=10, audio=20),
        cache_tokens_details=tokens(text=5),
        response_tokens_details=tokens(audio=9),
        tool_use_prompt_tokens_details=tokens(image=4),
    )
    assert usage.from_gemini(metadata) == {
        "prompt": 30,
        "cached": 5,
        "response": 9,
        "tool": 4,
        "thoughts": 2,
        "total": 45,
        "prompt_by": {"text": 10, "audio": 20},
        "cached_by": {"text": 5},
        "response_by": {"audio": 9},
        "tool_by": {"image": 4},
    }


def test_what_is_missing_stays_out_and_a_reported_zero_stays():
    metadata = types.UsageMetadata(prompt_token_count=3, response_token_count=0)
    assert usage.from_gemini(metadata) == {"prompt": 3, "response": 0}
    assert usage.from_gemini(types.UsageMetadata()) == {}
    assert usage.from_gemini(None) == {}


@pytest.mark.filterwarnings("ignore:SMELL")
def test_a_modality_not_known_here_keeps_its_name():
    details = [
        types.ModalityTokenCount(modality="SMELL", token_count=3),
        types.ModalityTokenCount(token_count=2),
        types.ModalityTokenCount(modality="AUDIO"),  # no count: nothing to keep
        *tokens(text=1),
        *tokens(text=4),
    ]
    read = usage.from_gemini(types.UsageMetadata(prompt_tokens_details=details))
    assert read == {"prompt_by": {"smell": 3, "modality_unspecified": 2, "text": 5}}


def test_prices_are_dated_and_those_of_the_page():
    assert set(usage.PRICES) == {"gemini-4-live", "gemini-3.8-live"}
    for prices in usage.PRICES.values():
        assert prices["in"] == {"text": 0.75, "audio": 3.0, "image": 1.0, "video": 1.0}
        assert prices["out"] == {"text": 4.5, "audio": 12.0}
        assert prices["as_of"] == "2026-12-25"
    assert usage.PRICES_URL.startswith("https://")


def test_nothing_is_priced_before_it_is_known_how_messages_add_up():
    assert usage.ADDS_UP is None
    one = {"turn": 1, "prompt": 5, "prompt_by": {"text": 5}}
    assert usage.counted([one]) is None
    assert usage.cost([one], MODEL) is None


def test_each_part_has_its_price(adds_up):
    adds_up("sum")

    def cost(**record):
        return usage.cost([{"turn": 1, **record}], MODEL)

    assert cost(prompt=MILLION, prompt_by={"audio": MILLION}) == pytest.approx(3)
    assert cost(prompt=MILLION, prompt_by={"image": MILLION}) == pytest.approx(1)
    assert cost(prompt=MILLION, prompt_by={"video": MILLION}) == pytest.approx(1)
    assert cost(tool=MILLION, tool_by={"text": MILLION}) == pytest.approx(0.75)
    assert cost(response=MILLION, response_by={"audio": MILLION}) == pytest.approx(12)
    assert cost(thoughts=MILLION) == pytest.approx(4.5)  # as text that it wrote
    # In the prompt already, and no discount is documented.
    cached = {"cached": MILLION, "cached_by": {"text": MILLION}}
    assert cost(prompt=MILLION, prompt_by={"text": MILLION}, **cached) == pytest.approx(0.75)


USAGES = [
    {"turn": 1, "prompt": 1, "prompt_by": {"text": 1}},
    {"turn": 1, "prompt": 10, "prompt_by": {"text": 10}},
    {"turn": 2, "prompt": 100, "prompt_by": {"text": 100}},
]


@pytest.mark.parametrize(
    ("how", "prompt"),
    [("sum", 111), ("last_of_turn", 110), ("last_of_connection", 100)],
)
def test_how_messages_add_up(adds_up, how, prompt):
    adds_up(how)
    assert sum(record["prompt"] for record in usage.counted(USAGES)) == prompt
    assert usage.cost(USAGES, MODEL) == pytest.approx(prompt * 0.75 / MILLION)


def test_a_cost_that_cannot_be_known_is_none(adds_up):
    adds_up("sum")
    good = USAGES[0]
    assert usage.cost([good], "gemini-9-live") is None
    assert usage.cost([], MODEL) is None
    for bad in (
        {"prompt": 5},  # no modalities
        {"response": 5, "response_by": {}},
        {"prompt": 5, "prompt_by": {"smell": 5}},
        {"prompt": 5, "prompt_by": {"text": 2}},  # 3 tokens of nobody knows what
    ):
        assert usage.cost([good, {"turn": 1, **bad}], MODEL) is None


def test_a_wrong_rule_is_an_error_not_a_number(adds_up):
    adds_up("average")
    with pytest.raises(ValueError):
        usage.counted(USAGES)
