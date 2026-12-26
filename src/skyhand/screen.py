"""The server's own pictures of the screen, for a page that does not capture it itself."""

import asyncio
import io
import logging
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from typing import NamedTuple, Protocol

from PIL import Image, JpegImagePlugin  # noqa: F401 - the plugin, so that packaging finds it

from .frames import HEIGHT, WIDTH
from .wayland import Raw

log = logging.getLogger(__name__)

_LONG_SIDE = 1536  # as the page's frames, see frameSize in web/src/lib/capture.ts
_QUALITY = 70
_FAILING = 2.0  # seconds of nothing but failures before saying so

_TURN = Image.Transpose
# What undoes each turn of wl_output.transform, whose angles are counter-clockwise.
_UPRIGHT = {1: _TURN.ROTATE_270, 2: _TURN.ROTATE_180, 3: _TURN.ROTATE_90}


class Picture(NamedTuple):
    jpeg: bytes
    overview: bytes  # small and grey, see frames.py


class Grabber(Protocol):
    """What skyhand.wayland.Screen does. Only end() may come from another thread."""

    outputs: int

    def available(self) -> bool: ...
    def grab(self, read: Callable[[Raw], Picture], output: str | None) -> Picture: ...
    def end(self) -> None: ...
    def close(self) -> None: ...


class Bridge(Protocol):
    def overview(self, pixels: bytes) -> None: ...
    async def which_screen(self) -> str | None: ...
    async def frame(
        self, jpeg: bytes, grabbed_at: float | None = None, screen: str | None = None
    ) -> None: ...


def frame_size(width: int, height: int) -> tuple[int, int]:
    scale = min(1, _LONG_SIDE / max(width, height))
    return max(1, round(width * scale)), max(1, round(height * scale))


def encode(raw: Raw) -> Picture:
    size = raw.width, raw.height
    image = Image.frombuffer("RGB", size, raw.data, "raw", raw.layout, raw.stride, 1)
    image = image.resize(frame_size(*size), Image.Resampling.BILINEAR)
    if turn := _UPRIGHT.get(raw.transform % 4):
        image = image.transpose(turn)
    if raw.transform >= 4:
        image = image.transpose(_TURN.FLIP_LEFT_RIGHT)
    file = io.BytesIO()
    image.save(file, "JPEG", quality=_QUALITY)
    # Stretched to the same shape whatever the screen's; every pixel counts.
    small = image.convert("L").resize((WIDTH, HEIGHT), Image.Resampling.BOX)
    return Picture(file.getvalue(), small.tobytes())


class Watcher:
    """Takes a picture each time the page asks, one at a time, for as long as run() runs.

    The page asks, rather than a clock here, so that a page that hangs, and with it the
    STOP button, also blinds the model.
    """

    def __init__(
        self,
        screen: Grabber,
        bridge: Bridge,
        tell: Callable[[bool, bool], None],  # whether pictures come, and `many`; on a change
        clock: Callable[[], float] = time.monotonic,  # the bridge's
    ):
        self._screen, self._bridge, self._tell, self._clock = screen, bridge, tell, clock
        self._asked = asyncio.Event()
        self._told: tuple[bool, bool] | None = None
        self._failing_since: float | None = None
        self.looks = 0  # pictures taken, or tried
        self.many = False  # whether there are more outputs than can be told apart

    def look(self) -> None:
        self._asked.set()

    async def run(self) -> None:
        thread = ThreadPoolExecutor(max_workers=1, thread_name_prefix="screen")
        loop = asyncio.get_running_loop()
        try:
            while True:
                await self._asked.wait()
                screen = await self._bridge.which_screen()
                began = self._clock()
                picture = await loop.run_in_executor(thread, self._grab, screen)
                self.many = self._screen.outputs > 1 and not (
                    screen or await self._bridge.which_screen()  # plugged in meanwhile
                )
                self._note(picture is not None)  # first: it may turn control off
                if picture:
                    self._bridge.overview(picture.overview)
                    # With the time, by which the bridge knows if it is newer than an action.
                    await self._bridge.frame(picture.jpeg, began, screen)
                self._asked.clear()
                self.looks += 1
        finally:
            self._screen.end()
            thread.submit(self._screen.close)
            thread.shutdown(wait=False)

    def _grab(self, screen: str | None) -> Picture | None:
        try:
            return self._screen.grab(encode, screen)
        except Exception as exc:  # noqa: BLE001 - there will be another picture
            if self._failing_since is None:
                log.warning("no picture of the screen: %s: %s", type(exc).__name__, exc)
            return None

    def _note(self, ok: bool) -> None:
        now = self._clock()
        if ok:
            self._failing_since = None
        elif self._failing_since is None:
            self._failing_since = now
        if ok or now - self._failing_since >= _FAILING:
            watching = ok
        elif self._told:
            watching = self._told[0]
        else:
            return  # too early to say
        if self._told != (watching, self.many):
            self._told = watching, self.many
            self._tell(*self._told)
