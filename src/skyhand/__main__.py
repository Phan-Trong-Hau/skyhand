"""Entry point: `skyhand` or `python -m skyhand`."""

import html
import logging
import os
import secrets
import signal
import sys
from collections.abc import MutableMapping
from contextlib import suppress
from dataclasses import replace
from pathlib import Path
from typing import NoReturn

import uvicorn
from evdev.uinput import UInputError

from .aim import gemini_aim
from .apps import Apps
from .config import ApiKey, Idle, Settings, history_path, load_settings, settings_path
from .history import History
from .input import open_desktop
from .language import Hearing, Language
from .live import LiveBridge, gemini_connect
from .lock import until_locked
from .logging import show_events
from .monitors import Monitors
from .safety import Guard
from .server import MAX_MESSAGE, Emit, create_app
from .stop_button import StopButton
from .wayland import Screen, socket_path
from .windows import Windows

_UINPUT_HELP = """\
{problem}

  echo 'KERNEL=="uinput", TAG+="uaccess", OPTIONS+="static_node=uinput"' \\
    | sudo tee /etc/udev/rules.d/60-skyhand-uinput.rules
  sudo udevadm control --reload && sudo udevadm trigger

{afterwards}"""
_UINPUT_WORDS = {
    "en": {
        "problem": "Skyhand cannot open /dev/uinput. Allow your login session to use it:",
        "afterwards": "(or reboot). After this, any program in your session can synthesise input.",
    },
    "vi": {
        "problem": "Skyhand không mở được /dev/uinput. Hãy cho phiên đăng nhập của bạn dùng nó:",
        "afterwards": "(hoặc khởi động lại máy). Sau đó, mọi chương trình trong phiên của bạn đều "
        "giả lập được chuột và bàn phím.",
    },
}


def _frozen() -> bool:
    """Whether this is the packaged server, made by PyInstaller."""
    return getattr(sys, "frozen", False)


def static_dir() -> Path:
    root = Path(sys._MEIPASS) if _frozen() else Path(__file__).resolve().parents[2]
    return root / "web" / "dist"


def restore_library_path(env: MutableMapping[str, str]) -> None:
    """Undo PyInstaller's LD_LIBRARY_PATH, so that wl-copy gets the system's libraries."""
    env.pop("LD_LIBRARY_PATH", None)
    original = env.pop("LD_LIBRARY_PATH_ORIG", None)
    if original is not None:
        env["LD_LIBRARY_PATH"] = original


def configure_logging() -> None:
    logging.basicConfig(level=logging.WARNING, format="%(levelname)s %(name)s: %(message)s")
    # At DEBUG these log request headers (the API key) and every message.
    for name in ("websockets", "google_genai"):
        logging.getLogger(name).setLevel(logging.WARNING)
    show_events()


def server_options(settings: Settings) -> dict:
    return {
        "host": settings.host,
        "port": settings.port,
        # At info level uvicorn logs WebSocket URLs, which carry the token,
        # even with the access log off.
        "log_level": "warning",
        "access_log": False,
        "ws": "websockets-sansio",
        "ws_max_size": MAX_MESSAGE,
        "ws_per_message_deflate": False,
        "server_header": False,
        "proxy_headers": False,
        "timeout_graceful_shutdown": 5,
    }


def _fail(message: str) -> NoReturn:
    print(message, file=sys.stderr)
    sys.exit(1)


def url_files(runtime_dir: Path) -> tuple[Path, Path]:
    """The URL as text, and as a page that leads a browser to it."""
    directory = runtime_dir / "skyhand"
    return directory / "url", directory / "open.html"


def write_url_files(runtime_dir: Path, url: str) -> None:
    """Put the URL, and so the token, where only this user can read it.

    `make open` hands the browser the page's path: command lines are visible to
    every user of the machine, so the URL itself must not be in one.
    """
    directory = runtime_dir / "skyhand"
    directory.mkdir(mode=0o700, exist_ok=True)
    directory.chmod(0o700)
    link = html.escape(url)
    page = (
        '<!doctype html><meta charset="utf-8"><title>Skyhand</title>'
        '<meta name="referrer" content="no-referrer">'
        f'<meta http-equiv="refresh" content="0;url={link}">'
        f'<a href="{link}">Skyhand</a>\n'
    )
    for path, text in zip(url_files(runtime_dir), (url + "\n", page), strict=True):
        path.unlink(missing_ok=True)  # a new file, never one with looser permissions
        with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as file:
            file.write(text)


def main() -> None:
    if _frozen():
        restore_library_path(os.environ)
    configure_logging()
    settings = load_settings(os.environ, Path(".env"), need_key=False)
    api_key = ApiKey(settings.api_key, settings_path(os.environ).with_name(".env"))
    language = Language(settings_path(os.environ).with_name("language"))
    hearing = Hearing(settings_path(os.environ).with_name("hearing"))
    idle = Idle(settings_path(os.environ).with_name("idle.json"))
    # Under systemd stdout goes to the journal, so the token must not be printed.
    service = os.environ.get("SKYHAND_SERVICE") == "1"
    runtime_dir = os.environ.get("XDG_RUNTIME_DIR")
    if service and not runtime_dir:
        _fail("XDG_RUNTIME_DIR is not set, so there is nowhere private to write the URL")
    # uvicorn raises SIGTERM again after shutting down. Its default would end the
    # process there and skip the cleanup below.
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    try:
        windows = Windows(socket_path(os.environ))
        monitors = Monitors(socket_path(os.environ))
        desktop = open_desktop(windows, monitors)  # blocks, so it comes before the event loop
    except (PermissionError, UInputError):
        _fail(_UINPUT_HELP.format(**_UINPUT_WORDS[language.value]))
    guard = Guard(settings.max_actions)
    history = History(history_path(os.environ))
    try:

        def make_bridge(emit: Emit) -> LiveBridge:
            current = replace(settings, api_key=api_key.value)
            return LiveBridge(
                gemini_connect(current),
                desktop,
                guard,
                emit,
                language=language.value,
                hearing=hearing.value,
                idle_minutes=idle.value,
                find_app=Apps(os.environ).find,
                locked=until_locked,
                model=settings.model,
                aim=gemini_aim(current),
            )

        token = secrets.token_urlsafe(24)
        app = create_app(
            settings,
            guard,
            make_bridge,
            token,
            static_dir(),
            history,
            settings_path(os.environ),
            lambda: Screen(socket_path(os.environ)),
            windows,
            lambda pressed, tell: StopButton(
                socket_path(os.environ),
                guard,
                pressed,
                tell,
                language.value,
                lambda: monitors.current,
            ),
            api_key,
            language,
            idle,
            hearing,
        )
        # In the fragment, which the browser never sends to any server.
        url = f"http://{settings.host}:{settings.port}/#{token}"
        if service:
            write_url_files(Path(runtime_dir), url)
            print(
                f"URL written to {url_files(Path(runtime_dir))[0]}; open it with `make open`",
                flush=True,
            )
        else:
            print(f"Open {url}", flush=True)
        uvicorn.run(app, **server_options(settings))
    finally:
        guard.stop()
        desktop.close()
        history.close()
        if service:
            for path in url_files(Path(runtime_dir)):
                with suppress(OSError):  # one failure must not keep the other
                    path.unlink()


if __name__ == "__main__":
    main()
