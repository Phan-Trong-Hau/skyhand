import pytest

from skyhand.config import ConfigError, load_settings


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
