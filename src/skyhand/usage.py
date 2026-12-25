"""Token counts that the API reports, and an estimate of what they cost."""

# USD per 1M tokens in the paid tier. Image and video share a price, and output
# includes what the model thinks.
PRICES_URL = "https://aistudio.google.com/docs/pricing"
_LIVE = {
    "in": {"text": 0.75, "audio": 3.0, "image": 1.0, "video": 1.0},
    "out": {"text": 4.5, "audio": 12.0},
    "as_of": "2026-12-25",
}
PRICES = {"gemini-4-live": _LIVE, "gemini-3.8-live": _LIVE}

# How the usage messages of a connection add up: "sum", "last_of_turn" or
# "last_of_connection". It is not documented; scripts/probe_usage.py measures it.
# Until that has been run nothing is added up, and there is no cost.
ADDS_UP: str | None = None

_COUNTS = {
    "prompt": "prompt_token_count",
    "cached": "cached_content_token_count",
    "response": "response_token_count",
    "tool": "tool_use_prompt_token_count",
    "thoughts": "thoughts_token_count",
    "total": "total_token_count",
}
_DETAILS = {
    "prompt_by": "prompt_tokens_details",
    "cached_by": "cache_tokens_details",
    "response_by": "response_tokens_details",
    "tool_by": "tool_use_prompt_tokens_details",
}
# Cached tokens are part of the prompt, and no discount is documented for these models.
_PRICED = {"prompt": "in", "tool": "in", "response": "out"}


def from_gemini(metadata) -> dict:
    """The counts as reported. What was not reported is left out: it is not zero."""
    read = {name: getattr(metadata, field, None) for name, field in _COUNTS.items()}
    for name, field in _DETAILS.items():
        read[name] = _by_modality(getattr(metadata, field, None) or []) or None
    return {name: value for name, value in read.items() if value is not None}


def _by_modality(details: list) -> dict[str, int]:
    found: dict[str, int] = {}
    for part in details:
        if part.token_count is not None:
            name = part.modality.value.lower() if part.modality else "modality_unspecified"
            found[name] = found.get(name, 0) + part.token_count
    return found


def counted(usages: list[dict]) -> list[dict] | None:
    """Those of one connection's `usage` records, oldest first, whose numbers add up."""
    match ADDS_UP:
        case None:
            return None
        case "sum":
            return list(usages)
        case "last_of_turn":
            return list({usage.get("turn"): usage for usage in usages}.values())
        case "last_of_connection":
            return usages[-1:]
    raise ValueError(f"unknown ADDS_UP: {ADDS_UP}")


def cost(usages: list[dict], model: str) -> float | None:
    """What one connection has cost in USD, at paid prices; None if that cannot be told."""
    prices = PRICES.get(model)
    records = counted(usages)
    if not prices or not records:
        return None
    costs = [_cost_of(record, prices) for record in records]
    return None if None in costs else sum(costs)


def _cost_of(record: dict, prices: dict) -> float | None:
    total = record.get("thoughts", 0) * prices["out"]["text"]
    for name, way in _PRICED.items():
        parts = record.get(f"{name}_by", {})
        # Tokens of an unknown kind have no price, and leaving them out would hide them.
        if sum(parts.values()) < record.get(name, 0) or not parts.keys() <= prices[way].keys():
            return None
        total += sum(count * prices[way][modality] for modality, count in parts.items())
    return total / 1_000_000
