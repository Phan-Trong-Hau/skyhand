"""One log line per event, carrying only fields that cannot hold content."""

import logging
import re

_EVENTS = logging.getLogger("skyhand.events")
# An allow list, so a new field is redacted until someone decides it is safe.
_FIELDS = {"state", "name", "result", "latency_ms"}
_PLAIN = re.compile(r"[\w.-]{1,64}", re.ASCII)  # one word: no free text, no new lines


def show_events() -> None:
    """Let events through while the other loggers stay at warning level."""
    _EVENTS.setLevel(logging.INFO)


def event(kind: str, **fields: object) -> None:
    parts = [f"event={kind}"]
    for field, value in fields.items():
        safe = field in _FIELDS and _PLAIN.fullmatch(str(value))
        parts.append(f"{field}={value if safe else '[redacted]'}")
    _EVENTS.info(" ".join(parts))
