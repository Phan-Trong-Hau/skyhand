"""The packages' own files, the check run on a built package, and the frozen server."""

import gzip
import importlib.util
import inspect
import os
import re
import shutil
import stat
import subprocess
import sys
import zipfile
from pathlib import Path

import pytest

from skyhand import __main__ as entry
from skyhand.input import open_desktop

ROOT = Path(__file__).resolve().parents[1]
RULE = (ROOT / "packaging" / "60-skyhand-uinput.rules").read_text().strip()

spec = importlib.util.spec_from_file_location("check", ROOT / "packaging" / "check.py")
check = importlib.util.module_from_spec(spec)
spec.loader.exec_module(check)


@pytest.mark.parametrize(
    "path", ["README.md", "README.vi.md", "scripts/setup.sh", "src/skyhand/__main__.py"]
)
def test_every_copy_of_the_udev_rule_is_the_packaged_one(path):
    assert RULE in (ROOT / path).read_text()


@pytest.mark.parametrize("name", ["after-install.sh", "after-remove.sh"])
def test_package_scripts_parse(name):
    # electron-builder replaces ${name} and fails on names that it does not know.
    text = (ROOT / "packaging" / name).read_text()
    assert not re.search(r"\$\{", text)
    subprocess.run(["bash", "-n"], input=text, text=True, check=True)


def remove(tmp_path, action="remove", other_rule=None):
    """Run after-remove.sh on a pretend system; returns its output, uinput and the calls."""
    system = tmp_path / "system"
    for name in ("dev", "usr/bin", "etc/udev/rules.d", "run/udev/static_node-tags/uaccess"):
        (system / name).mkdir(parents=True)
    uinput = system / "dev/uinput"
    uinput.touch()
    uinput.chmod(0o600)
    if shutil.which("setfacl"):  # as the uaccess tag does
        subprocess.run(["setfacl", "-m", "u:12345:rw", uinput], check=False)
    uinput.chmod(0o660)
    (system / "run/udev/static_node-tags/uaccess/uinput").symlink_to("/dev/uinput")
    if other_rule:
        (system / "etc/udev/rules.d/60-skyhand-uinput.rules").write_text(other_rule + "\n")
    stubs = tmp_path / "stubs"
    stubs.mkdir(exist_ok=True)
    for name in ("udevadm", "apparmor_status", "apparmor_parser"):
        (stubs / name).write_text(f'#!/bin/sh\necho "{name} $*" >> "{tmp_path}/calls"\n')
        (stubs / name).chmod(0o755)
    text = (ROOT / "packaging" / "after-remove.sh").read_text()
    text = re.sub(r"(?<![\w.])/(dev/uinput|usr|etc|run|opt)\b", rf"{system}/\1", text)
    done = subprocess.run(
        ["bash", "-s", action],
        input=text,
        text=True,
        capture_output=True,
        check=True,
        env={"PATH": f"{stubs}:{os.environ['PATH']}"},
    )
    calls = tmp_path / "calls"
    return done.stdout, uinput, calls.read_text() if calls.exists() else ""


def test_removing_the_package_takes_the_access_back(tmp_path):
    output, uinput, calls = remove(tmp_path)
    assert stat.S_IMODE(uinput.stat().st_mode) == 0o600
    if shutil.which("getfacl"):
        acl = subprocess.run(
            ["getfacl", "-pE", uinput], capture_output=True, text=True, check=True
        ).stdout
        assert "user:12345" not in acl  # masked, a later chmod would bring it back
    assert not (tmp_path / "system/run/udev/static_node-tags/uaccess/uinput").is_symlink()
    assert "udevadm control --reload" in calls and "udevadm trigger" in calls
    assert "restart" in output.lower()  # programs that hold it open keep it


def test_removing_the_package_works_without_setfacl(tmp_path):
    (tmp_path / "stubs").mkdir()
    (tmp_path / "stubs" / "setfacl").write_text("#!/bin/sh\nexit 1\n")
    (tmp_path / "stubs" / "setfacl").chmod(0o755)
    output, uinput, _ = remove(tmp_path)
    assert stat.S_IMODE(uinput.stat().st_mode) == 0o600
    assert "restart" in output.lower()


def test_removing_the_package_respects_another_rule(tmp_path):
    output, uinput, calls = remove(tmp_path, other_rule=RULE)
    assert stat.S_IMODE(uinput.stat().st_mode) == 0o660
    assert "60-skyhand-uinput.rules" in output
    assert "udevadm trigger" in calls


def test_a_rule_that_is_commented_out_does_not_count(tmp_path):
    _, uinput, _ = remove(tmp_path, other_rule="# " + RULE)
    assert stat.S_IMODE(uinput.stat().st_mode) == 0o600


def test_an_upgrade_leaves_the_access_alone(tmp_path):
    output, uinput, calls = remove(tmp_path, action="upgrade")
    assert stat.S_IMODE(uinput.stat().st_mode) == 0o660 and output == calls == ""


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
    found = check.leaks(tmp_path, ["my-odd-secret"], [])
    assert len(found) == 1 and name in found[0]
    assert KEY not in found[0] and "my-odd-secret" not in found[0]


def test_a_leak_across_two_reads_is_found(tmp_path):
    (tmp_path / "big").write_bytes(b"\0" * (check.CHUNK - 10) + KEY.encode() + b"\0" * 10)
    assert len(check.leaks(tmp_path, [], [])) == 1


def test_a_clean_package_passes(tmp_path):
    (tmp_path / "app.asar").write_bytes(b"GEMINI_API_KEY AIza")
    (tmp_path / "gone").symlink_to("nowhere")
    assert check.leaks(tmp_path, ["my-odd-secret", ""], ["/home/me"]) == []


def test_leaks_inside_compressed_files_are_found(tmp_path):
    with zipfile.ZipFile(tmp_path / "base_library.zip", "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("module.pyc", b"\0" * 5000 + KEY.encode())
    (tmp_path / "changelog.gz").write_bytes(gzip.compress(b"\0" * 5000 + KEY.encode()))
    assert len(check.leaks(tmp_path, [], [])) == 2


@pytest.mark.parametrize(
    "path", ["a-1.dist-info/direct_url.json", "a-1.dist-info/uv_cache.json", "app.asar"]
)
def test_a_folder_of_the_build_machine_is_found_and_not_printed(tmp_path, path):
    (tmp_path / path).parent.mkdir(exist_ok=True)
    (tmp_path / path).write_text('{"url":"file:///home/me/skyhand"}')
    found = check.leaks(tmp_path, [], ["/home/me"])
    assert len(found) == 1 and path in found[0] and "/home/me" not in found[0]


def test_a_folder_in_a_module_is_found():
    code = compile("prefix = '/home/me/python'", "module", "exec")
    assert check.module_leaks({"a": code}, [], ["/home/me"]) == [
        "module a: holds a folder of the machine that built it"
    ]


def test_the_folders_searched_for_are_only_those_of_this_machine():
    assert check.own_folders(Path("/home/me")) == [str(ROOT), "/home/me"]
    assert check.own_folders(Path("/root")) == [str(ROOT)]  # also in other people's builds


def fit_app(app):
    for name in ("LICENSE.txt", "LICENSE.electron.txt", "LICENSES.chromium.html"):
        (app / name).write_text("text")
    (app / "THIRD_PARTY_NOTICES.txt").write_text(
        "CPython OpenSSL google-genai certifi react libfuse SIL OPEN"
    )
    return app


def test_licences_must_be_in_the_package(tmp_path):
    assert len(check.license_problems(tmp_path, {})) == 10
    assert check.license_problems(fit_app(tmp_path), {}) == []


@pytest.mark.parametrize(
    "name", ["libindicator3.so.7", "libappindicator3.so.1", "libstdc++.so.6", "_dbm.cpython-314.so"]
)
def test_what_is_under_a_copyleft_licence_may_not_be_shipped(tmp_path, name):
    (fit_app(tmp_path) / "usr/lib").mkdir(parents=True)
    (tmp_path / "usr/lib" / name).touch()
    assert check.license_problems(tmp_path, {}) == [f"usr/lib/{name} may not be shipped"]
    assert len(check.license_problems(tmp_path, {"_dbm": None})) == 2


def test_module_constants_are_searched():
    code = compile(f"def f():\n    return {KEY!r}", "module", "exec")
    assert check.module_leaks({"a": code, "b": compile("x = 1", "b", "exec")}, [], []) == [
        "module a: holds a key"
    ]


FUSES = "\n".join(f"  {name} is {state}" for name, state in check.FUSES.items())


def test_fuses_are_compared():
    assert check.fuse_problems(FUSES) == []
    assert (
        len(check.fuse_problems(FUSES.replace("RunAsNode is Disabled", "RunAsNode is Enabled")))
        == 1
    )
    assert len(check.fuse_problems("")) == len(check.FUSES)


@pytest.mark.parametrize("without_input", [False, True])
def test_a_machine_without_uinput_fails_unless_told_so(monkeypatch, tmp_path, without_input):
    """The stand-in server always answers; only the check's own rule is at stake."""
    monkeypatch.setattr(check, "UINPUT", str(tmp_path / "missing"))
    started = []
    monkeypatch.setattr(check, "_serve", lambda command: started.append(command))
    server = tmp_path / "skyhand"
    server.write_text("#!/bin/sh\necho ok\n")
    server.chmod(0o755)
    if without_input:
        check.smoke(server, without_input=True)
        assert started == [[server, "--without-input"]]
    else:
        with pytest.raises(check.Failed, match="missing"):
            check.smoke(server)
        assert started == []


def test_the_self_test_encodes_and_draws():
    command = [sys.executable, ROOT / "packaging" / "sidecar.py", "--self-test"]
    done = subprocess.run(command, capture_output=True, text=True, check=False)
    assert (done.returncode, done.stdout) == (0, "ok\n"), done.stderr


@pytest.mark.parametrize("script", ["exit 1", "echo Open"])
def test_a_package_that_fails_its_self_test_is_not_started(monkeypatch, tmp_path, script):
    monkeypatch.setattr(check, "_serve", pytest.fail)
    server = tmp_path / "skyhand"
    server.write_text(f"#!/bin/sh\n{script}\n")
    server.chmod(0o755)
    with pytest.raises(check.Failed):
        check.smoke(server, without_input=True)


def test_the_stand_in_for_the_desktop_starts_like_the_real_one():
    code = (
        "import sys, runpy; import skyhand.__main__ as entry; entry.main = lambda: None; "
        "sys.argv[1:] = ['--without-input']; runpy.run_path(sys.argv[0] or PATH); "
        "windows = object(); assert entry.open_desktop(windows).windows is windows"
    ).replace("sys.argv[0] or PATH", repr(str(ROOT / "packaging" / "sidecar.py")))
    done = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, check=False)
    assert done.returncode == 0, done.stderr


def test_the_entry_in_the_launcher_has_the_name_that_people_read(tmp_path):
    with pytest.raises(check.Failed, match="missing"):
        check._entry(tmp_path)
    entry = tmp_path / check.DESKTOP
    entry.write_text("[Desktop Entry]\nName=skyhand\nExec=/opt/skyhand/skyhand %U\n")
    with pytest.raises(check.Failed, match="name Skyhand"):
        check._entry(tmp_path)
    entry.write_text("[Desktop Entry]\nName=Skyhand\nExec=/opt/skyhand/skyhand %U\n")
    check._entry(tmp_path)


def test_the_stand_in_is_opened_like_the_real_desktop(monkeypatch):
    """CI checks a package with it, where there is no /dev/uinput."""
    stand_in = importlib.util.spec_from_file_location("sidecar", ROOT / "packaging" / "sidecar.py")
    sidecar = importlib.util.module_from_spec(stand_in)
    monkeypatch.setattr(entry, "main", lambda: None)  # loading the script runs it
    monkeypatch.setattr(sys, "argv", ["sidecar.py"])
    stand_in.loader.exec_module(sidecar)
    real = inspect.signature(open_desktop).parameters
    assert list(inspect.signature(sidecar.NoDesktop).parameters) == list(real)
