"""The packages' own files, the check run on a built package, and the frozen server."""

import importlib.util
import re
import subprocess
import sys
from pathlib import Path

import pytest

from skyhand import __main__ as entry

ROOT = Path(__file__).resolve().parents[1]
RULE = (ROOT / "packaging" / "60-skyhand-uinput.rules").read_text().strip()

spec = importlib.util.spec_from_file_location("check", ROOT / "packaging" / "check.py")
check = importlib.util.module_from_spec(spec)
spec.loader.exec_module(check)


@pytest.mark.parametrize("path", ["README.md", "scripts/setup.sh", "src/skyhand/__main__.py"])
def test_every_copy_of_the_udev_rule_is_the_packaged_one(path):
    assert RULE in (ROOT / path).read_text()


@pytest.mark.parametrize("name", ["after-install.sh", "after-remove.sh"])
def test_package_scripts_parse(name):
    # electron-builder replaces ${name} and fails on names that it does not know.
    text = (ROOT / "packaging" / name).read_text()
    assert not re.search(r"\$\{", text)
    subprocess.run(["bash", "-n"], input=text, text=True, check=True)


# --- the frozen server ---


def test_the_page_comes_from_the_source_tree_or_the_bundle(monkeypatch, tmp_path):
    assert entry.static_dir() == ROOT / "web" / "dist"
    monkeypatch.setattr(sys, "frozen", True, raising=False)
    monkeypatch.setattr(sys, "_MEIPASS", str(tmp_path), raising=False)
    assert entry.static_dir() == tmp_path / "web" / "dist"


@pytest.mark.parametrize(
    ("before", "after"),
    [
        ({"LD_LIBRARY_PATH": "/bundle"}, {}),
        (
            {"LD_LIBRARY_PATH": "/bundle:/a", "LD_LIBRARY_PATH_ORIG": "/a"},
            {"LD_LIBRARY_PATH": "/a"},
        ),
        ({}, {}),
    ],
)
def test_programs_run_by_the_bundle_get_the_systems_libraries(before, after):
    entry.restore_library_path(before)
    assert before == after


# --- the check of a built package ---

KEY = "AIza" + "x" * 35


@pytest.mark.parametrize(
    ("name", "content"),
    [
        ("resources/.env", b""),
        ("resources/.env.local", b""),
        ("history.db", b""),
        ("a/history.db-wal", b""),
        ("app.asar", b"\0\0" + KEY.encode() + b"\0"),
        ("app.asar", b"..my-odd-secret.."),
    ],
)
def test_leaks_are_found_and_never_printed(tmp_path, name, content):
    path = tmp_path / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
    found = check.leaks(tmp_path, ["my-odd-secret"])
    assert len(found) == 1 and name in found[0]
    assert KEY not in found[0] and "my-odd-secret" not in found[0]


def test_a_leak_across_two_reads_is_found(tmp_path):
    (tmp_path / "big").write_bytes(b"\0" * (check.CHUNK - 10) + KEY.encode() + b"\0" * 10)
    assert len(check.leaks(tmp_path, [])) == 1


def test_a_clean_package_passes(tmp_path):
    (tmp_path / "app.asar").write_bytes(b"GEMINI_API_KEY AIza")
    (tmp_path / "gone").symlink_to("nowhere")
    assert check.leaks(tmp_path, ["my-odd-secret", ""]) == []
