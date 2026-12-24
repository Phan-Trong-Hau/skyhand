"""Check an unpacked package: nothing private in it, and its server runs.

    python packaging/check.py dist/packages/linux-unpacked

The server runs in an empty directory with a made-up key. It never gets control
on, and no session is started.
"""

import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
URL = "http://127.0.0.1:8765"
UINPUT = "/dev/uinput"
CHUNK = 1 << 20
_NAMES = re.compile(r"\.env(\..*)?|.*\.(db|sqlite3?)(-\w+)?")
_KEY = re.compile(rb"AIza[\w-]{35}|AQ\.[\w-]{40,}")
_OVERLAP = 600  # longer than any key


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
    tail = b""
    with path.open("rb") as file:
        while block := file.read(CHUNK):
            data = tail + block
            if _KEY.search(data) or any(secret in data for secret in known):
                return True
            tail = data[-_OVERLAP:]
    return False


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


def smoke(server: Path) -> str:
    """Run the server from an empty directory. Returns what was seen; raises on failure."""
    if _get("/healthz") is not None:
        raise RuntimeError(f"{URL} is already served: stop that skyhand first")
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
                [server], cwd=cwd, env=env, stdout=output, stderr=subprocess.STDOUT
            )
            try:
                deadline = time.monotonic() + 60
                while _get("/healthz") != '{"ok":true}':
                    if process.poll() is not None or time.monotonic() > deadline:
                        output.seek(0)
                        text = re.sub(r"#\S+", "#...", output.read())  # the token
                        if not os.access(UINPUT, os.W_OK) and "60-skyhand-uinput" in text:
                            return f"starts, but /healthz was NOT checked: no access to {UINPUT}"
                        raise RuntimeError(f"the server did not start:\n{text}")
                    time.sleep(0.1)
                if '<div id="root">' not in (_get("/") or ""):
                    raise RuntimeError("the page is not in the package")
            finally:
                process.terminate()
                try:
                    process.wait(15)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()
        if process.returncode:
            raise RuntimeError(f"the server ended with status {process.returncode}")
        if any(cwd.iterdir()):
            raise RuntimeError("the server wrote to its working directory")
    return "serves /healthz and the page from an empty directory"


def main(root: Path) -> int:
    server = root / "resources" / "sidecar" / "skyhand"
    if not server.is_file():
        print(f"FAIL  {server} is missing")
        return 1
    found = leaks(root, own_secrets())
    for leak in found:
        print(f"FAIL  {leak}")
    if found:
        return 1
    print("ok    no .env, key or database")
    try:
        print(f"ok    the server {smoke(server)}")
    except RuntimeError as error:
        print(f"FAIL  {error}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(Path(sys.argv[1]).resolve()))
