"""Check that this machine can run Skyhand. Never prints the API key."""

import os
import shutil
import socket
import sys
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path

from skyhand.config import ApiKey, ConfigError, Settings, load_settings, settings_path

_ROOT = Path(__file__).resolve().parents[1]
_PYTHON = (3, 12)


@dataclass(frozen=True)
class Check:
    name: str
    ok: bool
    hint: str  # what to do when it fails


class Probe:
    """What the checks ask of the machine."""

    def __init__(self, env: Mapping[str, str] = os.environ, env_file: Path = _ROOT / ".env"):
        self._env = env
        self._env_file = env_file

    def python_version(self) -> tuple[int, ...]:
        return tuple(sys.version_info[:3])

    def has_key(self) -> bool:
        try:
            saved = ApiKey("", settings_path(self._env).with_name(".env"))
            return bool(saved.value or load_settings(self._env, self._env_file))
        except (ConfigError, OSError, UnicodeError):  # their messages may quote the file
            return False

    def writable(self, path: Path) -> bool:
        return os.access(path, os.W_OK)

    def which(self, name: str) -> str | None:
        return shutil.which(name)

    def is_file(self, path: Path) -> bool:
        return path.is_file()

    def port_free(self, port: int) -> bool:
        with socket.socket() as sock:
            # As the server does, so a connection still closing does not count.
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                sock.bind((Settings.host, port))
            except OSError:
                return False
        return True

    def env(self, name: str) -> str:
        return self._env.get(name, "")


def run_checks(probe: Probe) -> list[Check]:
    port = Settings.port
    return [
        Check(
            "python",
            probe.python_version() >= _PYTHON,
            "Python 3.12 or newer is needed: run `uv sync`",
        ),
        Check(
            "api-key",
            probe.has_key(),
            "put it in the page's settings, or in .env as GEMINI_API_KEY",
        ),
        Check(
            "uinput",
            probe.writable(Path("/dev/uinput")),
            "/dev/uinput is not writable: add the udev rule printed by `make setup`",
        ),
        Check("wl-copy", bool(probe.which("wl-copy")), "sudo apt install wl-clipboard"),
        Check("web", probe.is_file(_ROOT / "web" / "dist" / "index.html"), "run `make build`"),
        Check(
            "port",
            probe.port_free(port),
            f"port {port} is taken: is Skyhand already running?",
        ),
        Check(
            "wayland",
            probe.env("XDG_SESSION_TYPE") == "wayland" and bool(probe.env("WAYLAND_DISPLAY")),
            "run this from a terminal in a Wayland desktop session",
        ),
    ]


def main(probe: Probe) -> int:
    checks = run_checks(probe)
    for check in checks:
        print(f"ok    {check.name}" if check.ok else f"FAIL  {check.name}: {check.hint}")
    return 0 if all(check.ok for check in checks) else 1


if __name__ == "__main__":
    sys.exit(main(Probe()))
