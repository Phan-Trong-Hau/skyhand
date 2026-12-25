"""Check the finished .deb and AppImage: contents, fuses, nothing private, a server that runs.

    uv run --group package python packaging/check.py [--without-input] dist/packages

The server runs in an empty directory with a made-up key. It never gets control
on, and no session is started. Without /dev/uinput the server cannot start, which
fails the check; --without-input starts it with no mouse and keyboard instead.
"""

import argparse
import gzip
import io
import marshal
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.request
import zipfile
from collections.abc import Mapping
from pathlib import Path
from types import CodeType
from typing import BinaryIO

ROOT = Path(__file__).resolve().parents[1]
URL = "http://127.0.0.1:8765"
UINPUT = "/dev/uinput"
DESKTOP = "io.github.phan_trong_hau.skyhand.desktop"
CHUNK = 1 << 20
_NAMES = re.compile(r"\.env(\..*)?|.*\.(db|sqlite3?)(-\w+)?")
_KEY = re.compile(rb"AIza[\w-]{35}|AQ\.[\w-]{40,}")
_OVERLAP = 600  # longer than any key
# As set in desktop/electron-builder.yml, in the words of `electron-fuses read`.
FUSES = {
    "RunAsNode": "Disabled",
    "EnableNodeOptionsEnvironmentVariable": "Disabled",
    "EnableNodeCliInspectArguments": "Disabled",
    "OnlyLoadAppFromAsar": "Enabled",
    "GrantFileProtocolExtraPrivileges": "Disabled",
}


class Failed(Exception):
    """The package is not fit to ship."""


def leaks(root: Path, secrets: list[str]) -> list[str]:
    """What must not be shipped, by name and by content. Never quotes a secret."""
    known = [secret.encode() for secret in secrets if secret]
    found = []
    for path in sorted(root.rglob("*")):
        if path.is_symlink() or not path.is_file():
            continue
        name = path.relative_to(root)
        if _NAMES.fullmatch(path.name):
            found.append(f"{name}: private file")
        elif _holds_secret(path, known):
            found.append(f"{name}: holds a key")
    return found


def _holds_secret(path: Path, known: list[bytes]) -> bool:
    with path.open("rb") as file:
        if _stream_holds_secret(file, known):
            return True
    if path.suffix == ".gz":
        with gzip.open(path) as file:
            return _stream_holds_secret(file, known)
    if path.suffix == ".zip":
        with zipfile.ZipFile(path) as archive:
            return any(
                _stream_holds_secret(io.BytesIO(archive.read(name)), known)
                for name in archive.namelist()
            )
    return False


def _stream_holds_secret(file: BinaryIO, known: list[bytes]) -> bool:
    tail = b""
    while block := file.read(CHUNK):
        data = tail + block
        if _KEY.search(data) or any(secret in data for secret in known):
            return True
        tail = data[-_OVERLAP:]
    return False


def module_leaks(modules: Mapping[str, CodeType], secrets: list[str]) -> list[str]:
    known = [secret.encode() for secret in secrets if secret]
    return [
        f"module {name}: holds a key"
        for name, code in modules.items()
        if _stream_holds_secret(io.BytesIO(marshal.dumps(code)), known)
    ]


def frozen_modules(server: Path) -> dict[str, CodeType]:
    """The Python modules, which PyInstaller compresses inside the program."""
    from PyInstaller.archive.readers import CArchiveReader  # only in the `package` group

    archive = CArchiveReader(str(server)).open_embedded_archive("PYZ.pyz")
    found = {name: archive.extract(name) for name in archive.toc}
    return {name: code for name, code in found.items() if code is not None}


def fuse_problems(report: str) -> list[str]:
    return [
        f"fuse {name} is not {state}"
        for name, state in FUSES.items()
        if not re.search(rf"^\s*{name} is {state}\s*$", report, re.MULTILINE)
    ]


def own_secrets() -> list[str]:
    """This machine's keys, which a build here could pick up."""
    secrets = [os.environ.get("GEMINI_API_KEY", "")]
    env = ROOT / ".env"
    if env.is_file():
        for line in env.read_text(encoding="utf-8").splitlines():
            name, _, value = line.partition("=")
            if name.strip().endswith("KEY"):
                secrets.append(value.strip().strip("\"'"))
    return secrets


def _get(path: str) -> str | None:
    try:
        with urllib.request.urlopen(URL + path, timeout=2) as response:
            return response.read().decode()
    except OSError:
        return None


def smoke(server: Path, without_input: bool = False) -> None:
    """Run the server from an empty directory; raises Failed."""
    if _run(server, "--self-test").strip() != "ok":
        raise Failed("the server's self-test did not run")
    if without_input:
        return _serve([server, "--without-input"])
    if not os.access(UINPUT, os.W_OK):
        raise Failed(
            f"{UINPUT} is missing or not writable, so the server was not checked "
            "(--without-input checks it with no mouse and keyboard)"
        )
    _serve([server])


def _serve(command: list) -> None:
    if _get("/healthz") is not None:
        raise Failed(f"{URL} is already served: stop that Skyhand first")
    with tempfile.TemporaryDirectory(prefix="skyhand-smoke-") as home:
        cwd = Path(home) / "empty"
        cwd.mkdir()
        env = {
            "PATH": "/usr/bin:/bin",
            "HOME": home,
            "XDG_CONFIG_HOME": f"{home}/config",
            "XDG_DATA_HOME": f"{home}/data",
            "GEMINI_API_KEY": "made-up-key-for-the-smoke-test",
        }
        with (Path(home) / "output").open("w+") as output:
            process = subprocess.Popen(
                command, cwd=cwd, env=env, stdout=output, stderr=subprocess.STDOUT
            )
            try:
                deadline = time.monotonic() + 60
                while _get("/healthz") != '{"ok":true}':
                    if process.poll() is not None or time.monotonic() > deadline:
                        output.seek(0)
                        text = re.sub(r"#\S+", "#...", output.read())  # the token
                        raise Failed(f"the server did not start:\n{text}")
                    time.sleep(0.1)
                if '<div id="root">' not in (_get("/") or ""):
                    raise Failed("the page is not in the package")
            finally:
                process.terminate()
                try:
                    process.wait(15)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()
        if process.returncode:
            raise Failed(f"the server ended with status {process.returncode}")
        if any(cwd.iterdir()):
            raise Failed("the server wrote to its working directory")


def _run(*command: str | Path, cwd: Path | None = None) -> str:
    done = subprocess.run(command, cwd=cwd, capture_output=True, text=True, check=False)
    if done.returncode:
        raise Failed(f"{Path(command[0]).name} failed: {done.stderr.strip()[-500:]}")
    return done.stdout


def _only(directory: Path, pattern: str) -> Path:
    found = list(directory.glob(pattern))
    if len(found) != 1:
        raise Failed(f"{len(found)} files match {pattern} in {directory}, not 1")
    return found[0].resolve()


def _same(packed: Path, source: str) -> None:
    if not packed.is_file() or packed.read_bytes() != (ROOT / "packaging" / source).read_bytes():
        raise Failed(f"{packed.name} is missing or is not packaging/{source}")


def _entry(directory: Path) -> None:
    """The launcher's entry has the name that people read, not that of the package."""
    entry = directory / DESKTOP
    if not entry.is_file():
        raise Failed(f"{DESKTOP} is missing")
    if "Name=Skyhand" not in entry.read_text().splitlines():
        raise Failed(f"{DESKTOP} does not have the name Skyhand")


def check_deb(deb: Path, out: Path) -> Path:
    """Unpack it, with its control files, and check what only a .deb has."""
    _run("dpkg-deb", "-R", deb, out)
    _same(out / "usr/lib/udev/rules.d/60-skyhand-uinput.rules", "60-skyhand-uinput.rules")
    _same(out / "DEBIAN/postinst", "after-install.sh")
    _same(out / "DEBIAN/postrm", "after-remove.sh")
    extra = {file.name for file in (out / "DEBIAN").iterdir()}
    if extra := extra - {"control", "md5sums", "postinst", "postrm"}:
        raise Failed(f"unexpected control files: {sorted(extra)}")
    control = (out / "DEBIAN/control").read_text()
    for pattern in (r"^Depends:.*\bwl-clipboard\b", r"^License: MIT$"):
        if not re.search(pattern, control, re.MULTILINE):
            raise Failed(f"control does not match {pattern}")
    _entry(out / "usr/share/applications")
    return out / "opt/skyhand"


def check_appimage(image: Path, out: Path) -> Path:
    out.mkdir()
    _run(image, "--appimage-extract", cwd=out)
    app = out / "squashfs-root"
    _entry(app)
    return app


def check_app(app: Path, without_input: bool) -> None:
    fuses = _run(
        ROOT / "desktop/node_modules/.bin/electron-fuses", "read", "--app", app / "skyhand"
    )
    server = app / "resources/sidecar/skyhand"
    modules = frozen_modules(server)
    if "skyhand.server" not in modules:
        raise Failed("the server's modules were not found, so they were not searched")
    if problems := fuse_problems(fuses) + module_leaks(modules, own_secrets()):
        raise Failed("\n".join(problems))
    smoke(server, without_input)


def main(packages: Path, without_input: bool) -> int:
    kinds = {"*.deb": check_deb, "*.AppImage": check_appimage}
    failed = False
    for pattern, unpack in kinds.items():
        with tempfile.TemporaryDirectory(prefix="skyhand-package-") as directory:
            out = Path(directory) / "package"
            try:
                app = unpack(_only(packages, pattern), out)
                if found := leaks(out, own_secrets()):
                    raise Failed("\n".join(found))
                check_app(app, without_input)
            except Failed as error:
                failed = True
                print(f"FAIL  {pattern[2:]}: {error}")
                continue
        how = "with no mouse and keyboard" if without_input else "with uinput"
        print(f"ok    {pattern[2:]}: contents, fuses, no private data; /healthz answers ({how})")
    return failed


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("packages", type=Path)
    parser.add_argument("--without-input", action="store_true")
    options = parser.parse_args()
    sys.exit(main(options.packages.resolve(), options.without_input))
