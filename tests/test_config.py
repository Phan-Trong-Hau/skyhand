import json
from pathlib import Path

import pytest

from skyhand.config import ConfigError, load_settings, read_level, save_level, settings_path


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
    assert json.loads(path.read_text()) == {"level": level}
    assert path.stat().st_mode & 0o777 == 0o600
    assert [p.name for p in path.parent.iterdir()] == ["settings.json"]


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
