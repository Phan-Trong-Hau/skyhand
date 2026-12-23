"""setup.sh, run against stand-in tools, and the service file."""

import configparser
import os
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]


def run_setup(tmp_path, tools=("uv", "node", "npm"), fail=None):
    """Run a copy of setup.sh with only stand-in tools; returns the result and calls."""
    repo = tmp_path / "re po"
    (repo / "scripts").mkdir(parents=True)
    (repo / "web").mkdir()
    shutil.copy(ROOT / "scripts" / "setup.sh", repo / "scripts")
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    calls = tmp_path / "calls"
    calls.touch()
    for name in (*tools, "sudo", "apt", "udevadm", "systemctl"):
        stub = bin_dir / name
        status = 3 if name == fail else 0
        stub.write_text(f'#!/bin/sh\necho "{name} $*" >> "{calls}"\nexit {status}\n')
        stub.chmod(0o755)
    for name in ("cat", "dirname"):
        (bin_dir / name).symlink_to(shutil.which(name))
    result = subprocess.run(
        [shutil.which("bash"), str(repo / "scripts" / "setup.sh")],
        check=False,
        env={"PATH": str(bin_dir), "HOME": str(tmp_path)},
        cwd=tmp_path,
        capture_output=True,
        text=True,
        timeout=20,
    )
    return result, calls.read_text().splitlines(), repo


def test_setup_installs_and_builds_but_only_prints_privileged_commands(tmp_path):
    result, calls, repo = run_setup(tmp_path)
    assert result.returncode == 0, result.stderr
    assert calls == ["uv sync --locked", "npm ci", "npm run build"]
    for command in ("sudo apt install wl-clipboard", "sudo tee /etc/udev/rules.d/", str(repo)):
        assert command in result.stdout


def test_setup_names_a_missing_tool(tmp_path):
    result, calls, _ = run_setup(tmp_path, tools=("uv", "node"))
    assert result.returncode == 1 and "npm" in result.stderr
    assert calls == []


def test_setup_stops_at_the_first_failure(tmp_path):
    result, calls, _ = run_setup(tmp_path, fail="uv")
    assert result.returncode != 0
    assert calls == ["uv sync --locked"]


def unit():
    parser = configparser.ConfigParser(interpolation=None, strict=False)
    parser.optionxform = str
    parser.read(ROOT / "deploy" / "skyhand.service")
    return parser


def test_service_is_hardened_but_can_reach_uinput_and_wayland():
    service = unit()["Service"]
    assert service["Restart"] == "on-failure"
    assert service["NoNewPrivileges"] == service["PrivateTmp"] == "yes"
    assert service["ProtectSystem"] == "strict"
    assert service["Environment"] == "SKYHAND_SERVICE=1"
    # The one writable place: it holds the URL.
    assert (service["RuntimeDirectory"], service["RuntimeDirectoryMode"]) == ("skyhand", "0700")
    assert "PrivateDevices" not in service and "DevicePolicy" not in service


@pytest.mark.parametrize(
    "target", ["setup", "dev", "build", "test", "lint", "run", "doctor", "open"]
)
def test_make_targets(target):
    done = subprocess.run(
        ["make", "-n", target],
        check=False,
        cwd=ROOT,
        capture_output=True,
        text=True,
        env={**os.environ, "XDG_RUNTIME_DIR": "/nowhere"},
    )
    assert done.returncode == 0, done.stderr
