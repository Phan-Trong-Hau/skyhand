"""What PyInstaller freezes: the same entry point as the `skyhand` command."""

import sys

import skyhand.__main__ as entry  # PyInstaller does not follow "from skyhand import __main__"
from skyhand.language import VOICES
from skyhand.monitors import Monitors
from skyhand.screen import encode
from skyhand.stop_button import draw
from skyhand.wayland import Raw
from skyhand.windows import Windows


class NoDesktop:
    """For checking a package where /dev/uinput is missing: it can do nothing at all."""

    def __init__(self, windows: Windows, monitors: Monitors | None = None):
        self.windows = windows
        self.monitors = monitors

    def close(self) -> None:
        pass


def self_test() -> None:
    """Use what Pillow loads only when needed, on made-up pixels: it may be left out."""
    width, height = 64, 32
    pixels = bytearray(b"\x20\x40\x60\xff" * (width * height))
    picture = encode(Raw(width, height, width * 4, "BGRX", 0, pixels))
    if not picture.jpeg.startswith(b"\xff\xd8\xff") or not picture.overview:
        raise SystemExit("the screen is not encoded")
    if any(
        len(draw(name).getcolors(1 << 16) or ()) < 3 for name in VOICES
    ):  # the pill, the square and letters, smooth
        raise SystemExit("the STOP button is not drawn")
    print("ok")


if sys.argv[1:] == ["--self-test"]:
    self_test()
else:
    if sys.argv[1:] == ["--without-input"]:
        entry.open_desktop = NoDesktop
    entry.main()
