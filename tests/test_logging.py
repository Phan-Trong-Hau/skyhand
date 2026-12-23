import logging

import pytest
from test_live import Bench, FakeSession, calls, heard, until

from skyhand import __main__ as entry
from skyhand.logging import event


def events(caplog) -> list[str]:
    return [r.getMessage() for r in caplog.records if r.name == "skyhand.events"]


@pytest.fixture(autouse=True)
def capture(caplog):
    caplog.set_level(logging.DEBUG)


def test_one_line_per_event(caplog):
    event("action", name="click", result="ok", latency_ms=12)
    assert events(caplog) == ["event=action name=click result=ok latency_ms=12"]


@pytest.mark.parametrize("field", ["text", "key", "token", "audio", "frame", "args", "detail"])
def test_fields_not_on_the_list_are_redacted(caplog, field):
    event("action", **{field: "hunter2"})
    assert events(caplog) == [f"event=action {field}=[redacted]"]


@pytest.mark.parametrize("value", ["two words", "a\nevent=forged", "x=y", "", "a" * 65])
def test_free_text_in_an_allowed_field_is_redacted(caplog, value):
    event("action", name=value)
    assert events(caplog) == ["event=action name=[redacted]"]


def test_events_are_shown_while_everything_else_stays_quiet(caplog):
    caplog.set_level(logging.WARNING)  # the root level outside pytest
    entry.configure_logging()
    assert logging.getLogger("skyhand.events").isEnabledFor(logging.INFO)
    for name in ("uvicorn.error", "websockets", "google_genai", "skyhand.server"):
        assert not logging.getLogger(name).isEnabledFor(logging.INFO), name


async def test_bridge_logs_state_and_actions_without_content(rig, caplog):
    session = FakeSession(
        [heard("secretspeech")],
        [
            calls(
                ("c1", "type_text", {"text": "secrettyped"}),
                ("c2", "secretname", {}),
                ("c3", "press_keys", {"keys": ["secretkey"]}),
            )
        ],
    )
    bench = Bench(rig, session)
    await bench.start()
    try:
        await until(lambda: len(session.responses) == 3)
    finally:
        await bench.bridge.close()
    lines = events(caplog)
    assert "event=session state=connecting" in lines
    assert "event=session state=connected" in lines
    actions = [line for line in lines if line.startswith("event=action ")]
    assert [line.split(" latency_ms=")[0] for line in actions] == [
        "event=action name=type_text result=ok",
        "event=action name=unknown result=error",
        "event=action name=press_keys result=error",
    ]
    assert all(line.split(" latency_ms=")[1].isdigit() for line in actions)
    assert "secret" not in "\n".join(lines)
