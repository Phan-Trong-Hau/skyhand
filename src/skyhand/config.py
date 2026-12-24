"""Settings, read from the environment and an optional .env file."""

from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path


@dataclass(frozen=True)
class Settings:
    api_key: str = field(repr=False)
    model: str = "gemini-4-live"
    host: str = "127.0.0.1"
    port: int = 8765
    max_actions: int = 15


def history_path(env: Mapping[str, str]) -> Path:
    """$XDG_DATA_HOME/skyhand/history.db; a relative XDG_DATA_HOME is ignored."""
    data = Path(env.get("XDG_DATA_HOME", ""))
    if not data.is_absolute():
        data = Path.home() / ".local" / "share"
    return data / "skyhand" / "history.db"


class ConfigError(Exception):
    """A required setting is missing or invalid."""


def load_settings(env: Mapping[str, str], env_file: Path | None = None) -> Settings:
    """Build Settings from env, falling back to env_file; env wins."""
    values = {**_read_env_file(env_file), **env}
    api_key = values.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise ConfigError("GEMINI_API_KEY is not set (export it or put it in .env)")
    model = values.get("GEMINI_MODEL", "").strip() or Settings.model
    return Settings(api_key=api_key, model=model)


def _read_env_file(path: Path | None) -> dict[str, str]:
    if path is None or not path.is_file():
        return {}
    values: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        name, value = line.split("=", 1)
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        values[name.strip()] = value
    return values
