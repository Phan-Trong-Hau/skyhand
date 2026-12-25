"""A STOP button on the screen itself, for while skyhand's window is out of the way.

A layer surface, as panels are: above every window, and it never gets the keyboard, so
it cannot take the focus from the window that the model types into. On desktops without
that protocol there is none.
"""

import asyncio
import logging
import mmap
import os
import struct
from collections.abc import Callable
from pathlib import Path
from typing import ClassVar

from PIL import Image, ImageDraw, ImageFont

from .safety import Guard
from .wayland import Wire, pack_text
from .windows import Listener

log = logging.getLogger(__name__)

WIDTH, HEIGHT = 104, 40
RED, WHITE = "#c8102e", "#ffffff"  # --stop and --stop-on in docs/design/tokens.css
_SCALE = 2  # drawn larger, to stay sharp on dense screens
_MARGIN = 16

_LAYERS = "zwlr_layer_shell_v1"
_OVERLAY = 3
_BOTTOM_RIGHT = 2 | 8
_ARGB = 0
_PRESSED = 1
_POLL = 0.1


def draw() -> Image.Image:
    size = WIDTH * _SCALE, HEIGHT * _SCALE
    image = Image.new("RGBA", size)
    pen = ImageDraw.Draw(image)
    pen.rounded_rectangle((0, 0, size[0] - 1, size[1] - 1), size[1] // 2, RED)
    middle, side = size[1] // 2, 11
    pen.rounded_rectangle((32, middle - side, 32 + 2 * side, middle + side), 4, WHITE)
    pen.text((72, middle), "STOP", WHITE, ImageFont.load_default(36), anchor="lm")
    return image


class _Button(Wire):
    needed: ClassVar = {"wl_compositor": 4, "wl_shm": 1, "wl_seat": 1, _LAYERS: 1}

    def __init__(self, deadline: float, pressed: Callable[[], None]):
        super().__init__(deadline)
        self._pressed = pressed

    def begin(self) -> None:
        super().begin()
        self._send(self._bound["wl_seat"], 0, struct.pack("=I", self._new(self._on_pointer)))
        self._surface = self._new()
        self._send(self._bound["wl_compositor"], 0, struct.pack("=I", self._surface))
        self._layer = self._new(self._on_layer)
        body = struct.pack("=IIII", self._layer, self._surface, 0, _OVERLAY)
        self._send(self._bound[_LAYERS], 0, body + pack_text("skyhand-stop"))
        self._send(self._layer, 0, struct.pack("=II", WIDTH, HEIGHT))
        self._send(self._layer, 1, struct.pack("=I", _BOTTOM_RIGHT))
        self._send(self._layer, 3, struct.pack("=iiii", 0, _MARGIN, _MARGIN, 0))
        self._send(self._layer, 4, struct.pack("=I", 0))  # no keyboard, ever
        self._send(self._surface, 6)

    def _on_layer(self, opcode: int, body: bytes) -> None:
        if opcode == 0:  # it may be drawn now
            self._send(self._layer, 6, body[:4])
            self._show()

    def _show(self) -> None:
        self._send(self._surface, 1, struct.pack("=Iii", self._draw(), 0, 0))
        self._send(self._surface, 8, struct.pack("=i", _SCALE))
        self._send(self._surface, 9, struct.pack("=iiii", 0, 0, WIDTH * 2, HEIGHT * 2))
        self._send(self._surface, 6)

    def _draw(self) -> int:
        image = draw()
        # Wayland wants the colours multiplied by the alpha.
        pixels = image.convert("RGBa").tobytes("raw", "BGRa")
        width, height = image.size
        pool, buffer = self._new(), self._new()
        fd = os.memfd_create("skyhand-stop", os.MFD_CLOEXEC)
        try:
            os.ftruncate(fd, len(pixels))
            with mmap.mmap(fd, len(pixels)) as area:
                area[:] = pixels
            self._send(self._bound["wl_shm"], 0, struct.pack("=Ii", pool, len(pixels)), fd)
        finally:
            os.close(fd)
        body = struct.pack("=IiiiiI", buffer, 0, width, height, width * 4, _ARGB)
        self._send(pool, 0, body)
        self._destroy(pool, 1)
        return buffer

    def _on_pointer(self, opcode: int, body: bytes) -> None:
        if opcode == 3 and struct.unpack("=IIII", body)[3] == _PRESSED:
            self._pressed()


class StopButton:
    """On the screen for as long as control is on."""

    def __init__(self, path: Path | None, guard: Guard, stop: Callable[[], None]):
        self._guard = guard
        self._listener = Listener(path, lambda deadline: _Button(deadline, stop))

    async def run(self) -> None:
        # The guard has no callbacks.
        try:
            shown = False
            while True:
                if self._guard.armed is not shown:
                    shown = self._guard.armed
                    if shown:
                        await self._listener.open()
                    else:
                        self._listener.close()
                await asyncio.sleep(_POLL)
        finally:
            self._listener.close()
