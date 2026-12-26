import importlib.util
import socket
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location("doctor", ROOT / "scripts" / "doctor.py")
doctor = importlib.util.module_from_spec(_spec)
sys.modules["doctor"] = doctor
_spec.loader.exec_module(doctor)

KEY = "AIza-very-secret-key"
NAMES = ["python", "api-key", "uinput", "wl-copy", "web", "port", "wayland"]


class Probe:
    """A machine on which everything works, until a test breaks one thing."""

    python = (3, 12, 0)
    key = True
    uinput = True
    wl_copy = "/usr/bin/wl-copy"
    built = True
    free = True
    session = "wayland"
    display = "wayland-1"

    def python_version(self):
        return self.python

    def has_key(self):
        return self.key

    def writable(self, path):
        assert path == Path("/dev/uinput")
        return self.uinput

    def which(self, name):
        assert name == "wl-copy"
        return self.wl_copy

    def is_file(self, path):
        assert path == ROOT / "web" / "dist" / "index.html"
        return self.built

    def port_free(self, port):
        assert port == 8765
        return self.free

    def env(self, name):
        return {"XDG_SESSION_TYPE": self.session, "WAYLAND_DISPLAY": self.display}[name]


def broken(**fields):
    probe = Probe()
    vars(probe).update(fields)
    return probe


def test_a_healthy_machine_passes():
    checks = doctor.run_checks(Probe())
    assert [c.name for c in checks] == NAMES
    assert all(c.ok for c in checks)


@pytest.mark.parametrize(
    "fields, name, hint",
    [
        ({"python": (3, 11, 9)}, "python", "3.12"),
        ({"key": False}, "api-key", "GEMINI_API_KEY"),
        ({"uinput": False}, "uinput", "udev"),
        ({"wl_copy": None}, "wl-copy", "wl-clipboard"),
        ({"built": False}, "web", "make build"),
        ({"free": False}, "port", "8765"),
        ({"session": "x11"}, "wayland", "Wayland"),
        ({"display": ""}, "wayland", "Wayland"),
    ],
)
def test_each_failure_has_a_hint(fields, name, hint):
    failed = [c for c in doctor.run_checks(broken(**fields)) if not c.ok]
    assert [c.name for c in failed] == [name]
    assert hint in failed[0].hint


@pytest.mark.parametrize("probe, code", [(Probe(), 0), (broken(free=False), 1)])
def test_exit_status(probe, code, capsys):
    assert doctor.main(probe) == code
    out = capsys.readouterr().out
    assert all(name in out for name in NAMES)


def test_the_key_is_never_printed(monkeypatch, tmp_path, capsys):
    env_file = tmp_path / ".env"
    env_file.write_text(f"GEMINI_API_KEY={KEY}\n")
    config = {"XDG_CONFIG_HOME": str(tmp_path / "config")}
    for environ in (config, {**config, "GEMINI_API_KEY": KEY}):
        probe = doctor.Probe(environ, env_file)
        assert probe.has_key()
        doctor.main(probe)
    captured = capsys.readouterr()
    assert KEY not in captured.out + captured.err


def test_missing_or_unreadable_env_file_means_no_key(tmp_path):
    env = {"XDG_CONFIG_HOME": str(tmp_path / "config")}
    assert not doctor.Probe(env, tmp_path / ".env").has_key()
    (tmp_path / ".env").write_bytes(b"GEMINI_API_KEY=\xff\xfe")
    assert not doctor.Probe(env, tmp_path / ".env").has_key()


def test_a_key_saved_by_the_page_counts(tmp_path):
    (tmp_path / "skyhand").mkdir()
    (tmp_path / "skyhand" / ".env").write_text(f"GEMINI_API_KEY={KEY}\n")
    assert doctor.Probe({"XDG_CONFIG_HOME": str(tmp_path)}, tmp_path / ".env").has_key()


def test_port_probe():
    probe = doctor.Probe({}, ROOT / "nothing")
    with socket.socket() as server:
        server.bind(("127.0.0.1", 0))
        server.listen()
        port = server.getsockname()[1]
        assert not probe.port_free(port)
    assert probe.port_free(port)
