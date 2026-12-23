"""The JSON events sent to the browser."""


def transcript(who: str, text: str) -> dict:
    """A piece of speech, not the whole line; who is "user" or "model"."""
    return {"type": "transcript", "who": who, "text": text}


def turn_complete() -> dict:
    return {"type": "turn_complete"}


def interrupted() -> dict:
    return {"type": "interrupted"}


def action(call_id: str, name: str, args: dict, result: dict) -> dict:
    return {"type": "action", "id": call_id, "name": name, "args": args, "result": result}


def status(state: str, detail: str = "") -> dict:
    """state is "connecting", "connected", "reconnecting" or "error"."""
    return {"type": "status", "state": state, "detail": detail}


def armed(value: bool) -> dict:
    return {"type": "armed", "value": value}
