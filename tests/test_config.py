import json
from pathlib import Path

import pytest

from skyhand.config import (
    DEFAULT_IDLE,
    IDLE_MINUTES,
    ApiKey,
    ConfigError,
    Idle,
    load_settings,
    read_level,
    save_level,
    settings_path,
)


def test_defaults():
    s = load_settings({"GEMINI_API_KEY": "k"})
    assert (s.model, s.host, s.port, s.max_actions) == ("gemini-4-live", "127.0.0.1", 8765, 15)


def test_missing_or_blank_key():
    for env in ({}, {"GEMINI_API_KEY": "  "}):
        with pytest.raises(ConfigError, match="GEMINI_API_KEY"):
            load_settings(env)


def test_env_file_and_real_env_wins(tmp_path):
    f = tmp_path / ".env"
    f.write_text('# c\n\nGEMINI_API_KEY="file"\nGEMINI_MODEL=m1\n')
    s = load_settings({"GEMINI_API_KEY": "real"}, f)
    assert (s.api_key, s.model) == ("real", "m1")


def test_missing_env_file_is_fine(tmp_path):
    assert load_settings({"GEMINI_API_KEY": "k"}, tmp_path / "no").api_key == "k"


def test_repr_hides_key():
    assert "sekret" not in repr(load_settings({"GEMINI_API_KEY": "sekret"}))


def test_settings_path(monkeypatch):
    assert settings_path({"XDG_CONFIG_HOME": "/c"}) == Path("/c/skyhand/settings.json")
    monkeypatch.setenv("HOME", "/h")
    for env in ({}, {"XDG_CONFIG_HOME": "relative"}):
        assert settings_path(env) == Path("/h/.config/skyhand/settings.json")


@pytest.mark.parametrize("level", ["ask", "needed", "full"])
def test_level_is_kept(tmp_path, level):
    path = tmp_path / "new" / "settings.json"
    save_level(path, "ask")
    save_level(path, level)
    assert read_level(path) == level
    assert json.loads(path.read_text())["level"] == level
    assert sorted(p.name for p in path.parent.iterdir()) == ["settings.json", "settings.key"]
    assert {p.stat().st_mode & 0o777 for p in path.parent.iterdir()} == {0o600}


def test_an_edited_level_means_ask(tmp_path, caplog):
    """The model could edit the file in a text editor."""
    path = tmp_path / "settings.json"
    path.write_text('{"level": "full"}')  # unsigned, and no key yet
    assert read_level(path) == "ask"
    save_level(path, "needed")
    good = path.read_text()
    path.write_text(good.replace("needed", "full"))
    assert read_level(path) == "ask"
    assert "not signed" in caplog.text
    for signature in (1, None, "", "é"):
        path.write_text(json.dumps({"level": "full", "signature": signature}))
        assert read_level(path) == "ask"
    path.write_text(good)
    assert read_level(path) == "needed"


def test_a_level_of_another_install_means_ask(tmp_path):
    here, there = tmp_path / "a" / "settings.json", tmp_path / "b" / "settings.json"
    save_level(here, "needed")
    save_level(there, "full")
    here.write_text(there.read_text())
    assert read_level(here) == "ask"


def test_a_deleted_level_or_key_means_ask(tmp_path):
    path, key = tmp_path / "settings.json", tmp_path / "settings.key"
    save_level(path, "full")
    signed = path.read_text()
    path.unlink()
    assert read_level(path) == "ask"
    path.write_text(signed)
    for content in (None, b"", b"short"):
        key.unlink(missing_ok=True)
        if content is not None:
            key.write_bytes(content)
        assert read_level(path) == "ask"
    save_level(path, "full")  # with a new key
    assert read_level(path) == "full"


@pytest.mark.parametrize(
    "content",
    [
        b"",
        b"full",
        b'"full"',
        b"[]",
        b"{}",
        b'{"level": "FULL"}',
        b'{"level": ["full"]}',
        b'{"level": "full"',
        b"\xff\xfe",
        b"[" * 100_000,
    ],
)
def test_damaged_settings_mean_ask(tmp_path, content, caplog):
    path = tmp_path / "settings.json"
    path.write_bytes(content)
    assert read_level(path) == "ask"
    assert "settings unreadable" in caplog.text


def test_only_missing_settings_mean_needed(tmp_path, caplog):
    assert read_level(tmp_path / "no" / "file") == "needed" and not caplog.text
    assert read_level(tmp_path) == "ask"  # there, but not readable as a file


NEW = "AIzaFake-key_for.tests0123456789"


def test_a_key_may_be_missing_if_it_can_be_given_later():
    assert load_settings({}, need_key=False).api_key == ""


def test_a_saved_key_is_private_and_wins(tmp_path):
    path = tmp_path / "new" / ".env"
    key = ApiKey("from the environment", path)
    assert key.value == "from the environment"
    key.save(NEW)
    assert key.value == NEW == ApiKey("from the environment", path).value
    assert path.stat().st_mode & 0o777 == 0o600
    assert path.parent.stat().st_mode & 0o777 == 0o700
    assert [p.name for p in path.parent.iterdir()] == [".env"]


def test_saving_a_key_keeps_other_settings_and_tightens_the_file(tmp_path):
    path = tmp_path / ".env"
    path.write_bytes(b"GEMINI_MODEL=m\n# x\nGEMINI_API_KEY=old\n GEMINI_API_KEY = older\n")
    path.chmod(0o644)
    ApiKey("", None).save(NEW)  # nowhere to keep it
    ApiKey("", path).save(NEW)
    assert path.read_text() == f"GEMINI_MODEL=m\n# x\nGEMINI_API_KEY={NEW}\n"
    assert path.stat().st_mode & 0o777 == 0o600


@pytest.mark.parametrize(
    "bad", ["", "short", f"{NEW}\n", f"{NEW}\nGEMINI_MODEL=x", f'"{NEW}"', "a b" * 10, "é" * 30]
)
def test_what_is_no_key_is_refused_and_not_repeated(tmp_path, bad):
    path = tmp_path / ".env"
    key = ApiKey("", path)
    with pytest.raises(ValueError, match="^not an API key$"):
        key.save(bad)
    assert key.value == "" and not path.exists()


def test_idle_minutes_are_five_until_changed_and_then_kept(tmp_path):
    path = tmp_path / "new" / "idle.json"
    idle = Idle(path)
    assert idle.value == DEFAULT_IDLE == 5
    for minutes in IDLE_MINUTES:
        idle.save(minutes)
        assert idle.value == minutes == Idle(path).value
    assert path.stat().st_mode & 0o777 == 0o600


@pytest.mark.parametrize("bad", [1, -5, 5.0, True, False, "5", None, [5], 10**9])
def test_other_idle_minutes_are_refused(tmp_path, bad):
    idle = Idle(tmp_path / "idle.json")
    with pytest.raises(ValueError, match="unknown"):
        idle.save(bad)
    assert idle.value == 5 and not list(tmp_path.iterdir())


@pytest.mark.parametrize(
    "content",
    [
        b"",
        b"0",
        b"{}",
        b'{"idle": 0}',
        b'{"idle": 0, "signature": "x"}',
        b'{"idle": false, "signature": 1}',
        b"\xff",
        b"[" * 100_000,
    ],
)
def test_the_model_cannot_turn_idle_off_by_editing_the_file(tmp_path, content):
    path = tmp_path / "idle.json"
    Idle(path).save(30)
    path.write_bytes(content)
    assert Idle(path).value == 5


def test_a_signature_is_good_for_its_own_value_only(tmp_path):
    path = tmp_path / "idle.json"
    Idle(path).save(30)
    path.write_text(path.read_text().replace("30", "0"))
    assert Idle(path).value == 5


def test_saving_idle_leaves_the_level_as_it_was(tmp_path):
    level = tmp_path / "settings.json"
    Idle(tmp_path / "idle.json").save(0)
    assert read_level(level) == "needed"  # still without a trace of one
    save_level(level, "full")
    Idle(tmp_path / "idle.json").save(10)
    assert read_level(level) == "full"
