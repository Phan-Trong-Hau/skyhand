"""Entry point: `skyhand` or `python -m skyhand`."""

import logging
import os
import secrets
import sys
from pathlib import Path
from typing import NoReturn

import uvicorn
from evdev.uinput import UInputError

from .config import ConfigError, Settings, load_settings
from .input import open_desktop
from .live import LiveBridge, gemini_connect
from .safety import Guard
from .server import MAX_MESSAGE, create_app

_STATIC_DIR = Path(__file__).resolve().parents[2] / "web" / "dist"

_UINPUT_HELP = """\
skyhand cannot open /dev/uinput. Allow your login session to use it:

  echo 'KERNEL=="uinput", TAG+="uaccess", OPTIONS+="static_node=uinput"' \\
    | sudo tee /etc/udev/rules.d/60-skyhand-uinput.rules
  sudo udevadm control --reload && sudo udevadm trigger

(or reboot). After this, any program in your session can synthesise input."""


def configure_logging() -> None:
    logging.basicConfig(level=logging.WARNING, format="%(levelname)s %(name)s: %(message)s")
    # At DEBUG these log request headers (the API key) and every message.
    for name in ("websockets", "google_genai"):
        logging.getLogger(name).setLevel(logging.WARNING)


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


def main() -> None:
    configure_logging()
    try:
        settings = load_settings(os.environ, Path(".env"))
    except ConfigError as exc:
        _fail(str(exc))
    try:
        desktop = open_desktop()  # blocks, so it comes before the event loop
    except (PermissionError, UInputError):
        _fail(_UINPUT_HELP)
    guard = Guard(settings.max_actions)
    try:
        connect = gemini_connect(settings)
        token = secrets.token_urlsafe(24)
        app = create_app(
            settings,
            guard,
            lambda emit: LiveBridge(connect, desktop, guard, emit),
            token,
            _STATIC_DIR,
        )
        # In the fragment, which the browser never sends to any server.
        print(f"Open http://{settings.host}:{settings.port}/#{token}", flush=True)
        uvicorn.run(app, **server_options(settings))
    finally:
        guard.stop()
        desktop.close()


if __name__ == "__main__":
    main()
