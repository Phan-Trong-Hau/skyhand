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
import time
from collections.abc import Callable
from pathlib import Path
from typing import ClassVar

from PIL import Image, ImageDraw, ImageFont

from .language import DEFAULT_LANGUAGE
from .safety import Guard
from .wayland import OutputWire, pack_text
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
_PATIENCE = 2.0  # seconds, for the compositor to have it drawn
_RETRY, _RETRY_MOST = 0.5, 30.0  # seconds before showing it again, longer each time


def draw(language: str = DEFAULT_LANGUAGE) -> Image.Image:
    size = WIDTH * _SCALE, HEIGHT * _SCALE
    image = Image.new("RGBA", size)
    pen = ImageDraw.Draw(image)
    pen.rounded_rectangle((0, 0, size[0] - 1, size[1] - 1), size[1] // 2, RED)
    middle, side = size[1] // 2, 11
    pen.rounded_rectangle((32, middle - side, 32 + 2 * side, middle + side), 4, WHITE)
    font, left = ImageFont.load_default(36), 72
    word = "DUNG" if language == "vi" else "STOP"
    pen.text((left, middle), word, WHITE, font, anchor="lm")
    if language == "vi":
        start = left + font.getlength("D")
        _make_u_horn_grave(image, start, start + font.getlength("U"), middle - 13)
    return image


def _make_u_horn_grave(image: Image.Image, start: float, end: float, top: int) -> None:
    """Turn the U into the "Ừ" of DỪNG, which Pillow's font lacks."""
    smooth = 4
    marks = Image.new("L", (image.width * smooth, image.height * smooth))
    pen, centre = ImageDraw.Draw(marks), (start + end) / 2
    horn = [(end - 4, top + 2), (end - 1, top + 1), (end + 1, top - 1), (end + 1, top - 5)]
    grave = [(centre - 7, top - 11), (centre, top - 5)]
    for line in (horn, grave):
        points = [(x * smooth, y * smooth) for x, y in line]
        pen.line(points, 255, 3 * smooth, joint="curve")
    image.paste(WHITE, mask=marks.resize(image.size, Image.Resampling.LANCZOS))


class _Button(OutputWire):
    needed: ClassVar = {"wl_compositor": 4, "wl_shm": 1, "wl_seat": 1, _LAYERS: 1}

    def __init__(
        self, deadline: float, pressed: Callable[[], None], language: str, monitor: str | None
    ):
        super().__init__(deadline)
        self.monitor = monitor
        self._pressed = pressed
        self._image = draw(
            language
        )  # now, on the connecting thread: later the event loop would wait
        self.shown = self.gone = False

    def begin(self) -> None:
        super().begin()
        # 0: the compositor chooses.
        output = self._output_objects[self._find_output(self.monitor)] if self.monitor else 0
        self._send(self._bound["wl_seat"], 0, struct.pack("=I", self._new(self._on_pointer)))
        self._surface = self._new()
        self._send(self._bound["wl_compositor"], 0, struct.pack("=I", self._surface))
        self._layer = self._new(self._on_layer)
        body = struct.pack("=IIII", self._layer, self._surface, output, _OVERLAY)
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
            self.shown = True
        elif opcode == 1:
            self.gone = True

    def _show(self) -> None:
        self._send(self._surface, 1, struct.pack("=Iii", self._draw(), 0, 0))
        self._send(self._surface, 8, struct.pack("=i", _SCALE))
        self._send(self._surface, 9, struct.pack("=iiii", 0, 0, WIDTH * 2, HEIGHT * 2))
        self._send(self._surface, 6)

    def _draw(self) -> int:
        image = self._image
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

    def __init__(
        self,
        path: Path | None,
        guard: Guard,
        stop: Callable[[], None],
        tell: Callable[[bool], None] = lambda shown: None,
        language: str = DEFAULT_LANGUAGE,
        where: Callable[[], str | None] = lambda: None,
    ):
        """`tell` hears that the button cannot be shown, and when that is over. `where` names
        the monitor that it has to be on, if there are several.
        """
        self._where = where
        self._guard = guard
        self._tell = tell
        self._listener = Listener(path, lambda deadline: _Button(deadline, stop, language, where()))
        self._missing = False  # as last told

    async def run(self) -> None:
        # The guard has no callbacks.
        try:
            while True:
                if self._guard.armed:
                    self._listener.look_again()
                    await self._keep()
                self._report(missing=False)  # none is needed now
                self._listener.close()
                while self._guard.armed:  # on a desktop that has no such buttons
                    await asyncio.sleep(_POLL)
                await asyncio.sleep(_POLL)
        finally:
            self._listener.close()

    async def _keep(self) -> None:
        """Show it until control is off, again and again if the compositor takes it away."""
        retry = _RETRY
        while self._guard.armed:
            if await self._listener.open() and await self._shown():
                self._report(missing=False)
                retry = _RETRY
                while self._guard.armed and self._is_there() and self._is_in_place():
                    await asyncio.sleep(_POLL)
                if self._guard.armed and self._is_there():
                    self._listener.close()  # and at once again, on the other monitor
                    continue
            self._listener.close()
            if self._listener.absent or not self._guard.armed:
                return
            self._report(missing=True)
            await self._pause(retry)
            retry = min(2 * retry, _RETRY_MOST)

    async def _shown(self) -> bool:
        end = time.monotonic() + _PATIENCE
        while (wire := self._listener.wire) and not wire.gone and time.monotonic() < end:
            if wire.shown:
                return True
            await asyncio.sleep(_POLL / 10)
        return False

    def _is_there(self) -> bool:
        wire = self._listener.wire
        return wire is not None and not wire.gone

    def _is_in_place(self) -> bool:
        return self._listener.wire.monitor == self._where()

    async def _pause(self, seconds: float) -> None:
        end = time.monotonic() + seconds
        while self._guard.armed and time.monotonic() < end:
            await asyncio.sleep(_POLL)

    def _report(self, missing: bool) -> None:
        if missing is not self._missing:
            self._missing = missing
            self._tell(not missing)
