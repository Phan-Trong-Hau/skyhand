"""Settings, read from the environment and an optional .env file."""

import hmac
import json
import logging
import os
import re
import secrets
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path

from .safety import DEFAULT_LEVEL, LEVELS

log = logging.getLogger(__name__)

_API_KEY = "GEMINI_API_KEY"
_VALID_KEY = re.compile(r"[\w.~+/=-]{20,512}", re.ASCII)  # no quotes, spaces or new lines
_OFF = {"0", "false", "no", "off"}
_KEY_SIZE = 32  # of the random key that signs a setting, in the .key beside it


@dataclass(frozen=True)
class Settings:
    api_key: str = field(repr=False)
    model: str = "gemini-4-live"
    host: str = "127.0.0.1"
    port: int = 8765
    max_actions: int = 15
    trace: bool = True  # keep a trace of each session in the history


def history_path(env: Mapping[str, str]) -> Path:
    """$XDG_DATA_HOME/skyhand/history.db; a relative XDG_DATA_HOME is ignored."""
    data = Path(env.get("XDG_DATA_HOME", ""))
    if not data.is_absolute():
        data = Path.home() / ".local" / "share"
    return data / "skyhand" / "history.db"


def settings_path(env: Mapping[str, str]) -> Path:
    """$XDG_CONFIG_HOME/skyhand/settings.json; a relative XDG_CONFIG_HOME is ignored."""
    config = Path(env.get("XDG_CONFIG_HOME", ""))
    if not config.is_absolute():
        config = Path.home() / ".config"
    return config / "skyhand" / "settings.json"


def read_level(path: Path) -> str:
    """The saved permission level. With no trace of one, the default; otherwise the
    strictest, unless it is signed: the model could write the file in a text editor.
    """
    return _read_choice(path, "level", LEVELS, DEFAULT_LEVEL, LEVELS[0])


def save_level(path: Path, level: str) -> None:
    _save_choice(path, "level", level)


# After how many minutes without the user a session may end by itself; 0: never.
IDLE_MINUTES = (2, 5, 10, 30, 0)
DEFAULT_IDLE = 5


class Idle:
    """The user's choice of those, kept signed as the level is. Anything else means the default."""

    def __init__(self, path: Path | None = None):
        self._path = path
        self.value = DEFAULT_IDLE
        if path:
            self.value = _read_choice(path, "idle", IDLE_MINUTES, DEFAULT_IDLE, DEFAULT_IDLE)

    def save(self, value: int) -> None:
        if not _is_one_of(value, IDLE_MINUTES):
            raise ValueError("unknown number of minutes")
        if self._path:
            _save_choice(self._path, "idle", value)
        self.value = value


def _is_one_of(value: object, choices: tuple) -> bool:
    return any(type(value) is type(choice) and value == choice for choice in choices)


def _read_choice[T: (str, int)](
    path: Path, name: str, choices: tuple[T, ...], default: T, damaged: T
) -> T:
    """The signed value; `default` if there never was one, `damaged` for anything else."""
    key_file = path.with_suffix(".key")
    try:
        saved = json.loads(path.read_bytes())
        value, signature = saved[name], saved["signature"]
        signed = _is_one_of(value, choices) and isinstance(signature, str)
        if signed and hmac.compare_digest(
            signature.encode(), _sign(_read_key(key_file), name, value).encode()
        ):
            return value
        problem = "not signed by this Skyhand"
    except FileNotFoundError as exc:
        if not (os.path.lexists(path) or os.path.lexists(key_file)):
            return default
        problem = f"no {Path(exc.filename).name}"
    except (OSError, ValueError, LookupError, TypeError, RecursionError) as exc:
        problem = type(exc).__name__
    log.warning("settings unreadable (%s), so the %s is %s: %s", problem, name, damaged, path)
    return damaged


def _save_choice(path: Path, name: str, value: str | int) -> None:
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    key_file = path.with_suffix(".key")
    try:
        key = _read_key(key_file)
    except (FileNotFoundError, ValueError):
        key = secrets.token_bytes(_KEY_SIZE)
        replace_file(key_file, key)
    replace_file(path, json.dumps({name: value, "signature": _sign(key, name, value)}).encode())


def _read_key(path: Path) -> bytes:
    key = path.read_bytes()
    if len(key) != _KEY_SIZE:
        raise ValueError("bad key")
    return key


def _sign(key: bytes, name: str, value: str | int) -> str:
    return hmac.new(key, f"skyhand {name} {value}".encode(), "sha256").hexdigest()


def replace_file(path: Path, content: bytes) -> None:
    """Replace the file as a whole, so that it is never half written."""
    draft = path.with_name(f"{path.name}.{os.getpid()}")
    draft.unlink(missing_ok=True)
    with os.fdopen(os.open(draft, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as file:
        file.write(content)
    draft.replace(path)


class ConfigError(Exception):
    """A required setting is missing or invalid."""


class ApiKey:
    """The key that the next session uses. One saved here wins over any other."""

    def __init__(self, value: str = "", path: Path | None = None):
        """`path` is an .env of the user's own, whose other settings are kept."""
        self._path = path
        self.value = _read_env_file(path).get(_API_KEY, "").strip() or value

    def save(self, value: str) -> None:
        """Keep it where only this user can read it. Raises ValueError, which does not repeat it."""
        if not _VALID_KEY.fullmatch(value):
            raise ValueError("not an API key")
        if self._path:
            self._write(value)
        self.value = value

    def _write(self, value: str) -> None:
        self._path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        self._path.parent.chmod(0o700)
        old = self._path.read_bytes().splitlines() if self._path.exists() else []
        name = _API_KEY.encode()
        kept = [line for line in old if line.strip() and line.split(b"=")[0].strip() != name]
        replace_file(self._path, b"\n".join([*kept, name + b"=" + value.encode(), b""]))


def load_settings(
    env: Mapping[str, str], env_file: Path | None = None, need_key: bool = True
) -> Settings:
    """Build Settings from env, falling back to env_file; env wins."""
    values = {**_read_env_file(env_file), **env}
    api_key = values.get(_API_KEY, "").strip()
    if need_key and not api_key:
        raise ConfigError("GEMINI_API_KEY is not set (export it or put it in .env)")
    model = values.get("GEMINI_MODEL", "").strip() or Settings.model
    trace = values.get("SKYHAND_TRACE", "").strip().casefold() not in _OFF
    return Settings(api_key=api_key, model=model, trace=trace)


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
