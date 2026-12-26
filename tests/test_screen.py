"""Pictures for the model from raw ones, and when they are taken."""

import asyncio
import io
import threading

import pytest
from PIL import Image, ImageDraw, ImageFont

from skyhand.frames import HEIGHT, SIZE, WIDTH, changed_at, covered_at
from skyhand.screen import Watcher, encode, frame_size
from skyhand.wayland import CaptureError, Raw


def raw(image, layout="BGRX", transform=0, stride=None):
    data = image.convert("RGB").tobytes("raw", layout, stride or 0)
    return Raw(*image.size, stride or image.width * 4, layout, transform, data)


def opened(jpeg):
    return Image.open(io.BytesIO(jpeg))


def near(pixel, colour):
    return all(abs(a - b) < 12 for a, b in zip(pixel, colour, strict=True))


@pytest.mark.parametrize(
    ("size", "sent"),
    [
        ((3840, 2160), (1536, 864)),
        ((2160, 3840), (864, 1536)),
        ((800, 600), (800, 600)),
        ((10000, 1), (1536, 1)),
    ],
)
def test_frame_size_is_the_pages(size, sent):
    assert frame_size(*size) == sent


@pytest.mark.parametrize("layout", ["BGRX", "RGBX"])
def test_colours(layout):
    picture = encode(raw(Image.new("RGB", (640, 360), (200, 100, 30)), layout))
    image = opened(picture.jpeg)
    assert (image.format, image.size) == ("JPEG", (640, 360))
    assert near(image.getpixel((300, 200)), (200, 100, 30))
    # as `greys` in web/src/lib/jpeg.ts
    assert len(picture.overview) == SIZE
    assert abs(picture.overview[0] - ((200 * 77 + 100 * 150 + 30 * 29) >> 8)) <= 1


def test_padded_rows():
    assert near(
        opened(encode(raw(Image.new("RGB", (10, 10), "red"), stride=64)).jpeg).getpixel((9, 9)),
        (255, 0, 0),
    )


CORNERS = {"red": (0, 0), "lime": (1, 0), "blue": (0, 1), "white": (1, 1)}


def upright():
    image = Image.new("RGB", (320, 160))
    for colour, (x, y) in CORNERS.items():
        image.paste(colour, (x * 160, y * 80, x * 160 + 160, y * 80 + 80))
    return image


# How a compositor makes the contents: a flip around the vertical axis, then a turn
# counter-clockwise, which is what Pillow's angles are too.
@pytest.mark.parametrize("transform", range(8))
def test_turns_the_picture_upright(transform):
    image = upright()
    if transform >= 4:
        image = image.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    image = image.rotate(90 * (transform % 4), expand=True)
    picture = encode(raw(image, transform=transform))
    shown = opened(picture.jpeg).convert("RGB")
    assert shown.size == (320, 160)
    for colour, (x, y) in CORNERS.items():
        expected = Image.new("RGB", (1, 1), colour).getpixel((0, 0))
        assert near(shown.getpixel((80 + x * 160, 40 + y * 80)), expected)
    small = Image.frombytes("L", (WIDTH, HEIGHT), picture.overview)
    assert small.getpixel((WIDTH - 9, HEIGHT - 9)) > 250


def desktop(word="Reply", window=False):
    image = Image.new("RGB", (1920, 1080), "#f4f4f4")
    draw = ImageDraw.Draw(image)
    font = ImageFont.load_default(16)
    for row in range(20):
        draw.text((400, 100 + row * 40), f"A line of text, number {row}", "#222", font)
    draw.rounded_rectangle((900, 500, 1020, 540), 8, "#dddddd")
    draw.text((935, 510), word, "#111111", font)
    if window:
        draw.rectangle((850, 400, 1300, 800), "#30343c")
    return encode(raw(image)).overview


def test_the_click_checks_see_what_they_saw_in_the_pages_pictures():
    at = 960 * 1000 // 1920, 520 * 1000 // 1080
    before = desktop()
    assert not changed_at(before, desktop(), *at)
    assert changed_at(before, desktop("Send"), *at)
    assert not covered_at(before, desktop("Send"), *at)
    assert covered_at(before, desktop(window=True), *at)


class FakeScreen:
    def __init__(self):
        self.outputs, self.failing, self.grabs = 1, False, 0
        self.wanted = []
        self.gate = threading.Event()
        self.gate.set()
        self.ended = threading.Event()
        self.closed = threading.Event()

    def grab(self, read, output=None):
        self.grabs += 1
        self.wanted.append(output)
        assert self.gate.wait(5)
        if self.failing or self.ended.is_set():
            raise CaptureError("no")
        return read(raw(Image.new("RGB", (64, 36), "red")))

    def end(self):
        self.ended.set()
        self.gate.set()

    def close(self):
        self.closed.set()


class FakeBridge:
    def __init__(self):
        self.taken, self.times, self.screens = [], [], []
        self.shown = None  # the monitor worked on, if there are several

    async def which_screen(self):
        return self.shown

    def overview(self, pixels):
        self.taken.append(len(pixels))

    async def frame(self, jpeg, grabbed_at, screen=None):
        self.screens.append(screen)
        self.times.append(grabbed_at)
        self.taken.append(jpeg[:3])


class Rig:
    def __init__(self):
        self.screen, self.bridge, self.told = FakeScreen(), FakeBridge(), []
        self.now = 0.0
        tell = lambda watching, many: self.told.append((watching, many))
        self.watcher = Watcher(self.screen, self.bridge, tell, clock=lambda: self.now)
        self.task = asyncio.create_task(self.watcher.run())

    async def look(self):
        """Ask for a picture and wait until it was taken, or not."""
        before = self.watcher.looks
        self.watcher.look()
        async with asyncio.timeout(5):
            while self.watcher.looks == before:
                await asyncio.sleep(0.001)


@pytest.fixture
async def rig():
    rig = Rig()
    yield rig
    rig.task.cancel()
    await asyncio.gather(rig.task, return_exceptions=True)


FRAME = [SIZE, b"\xff\xd8\xff"]


async def test_takes_no_picture_unasked(rig):
    await asyncio.sleep(0.05)
    assert rig.screen.grabs == 0


async def test_a_picture_goes_to_the_bridge(rig):
    await rig.look()
    await rig.look()
    assert rig.bridge.taken == FRAME * 2
    assert rig.told == [(True, False)]


async def test_the_bridge_hears_when_the_grab_began(rig):
    """Not when it ended: what the picture shows may be as old as that."""
    rig.now = 5.0
    rig.screen.gate.clear()
    rig.watcher.look()
    async with asyncio.timeout(5):
        while not rig.screen.grabs:
            await asyncio.sleep(0.001)
    rig.now = 6.0
    rig.screen.gate.set()
    async with asyncio.timeout(5):
        while not rig.bridge.times:
            await asyncio.sleep(0.001)
    assert rig.bridge.times == [5.0]


async def test_one_picture_at_a_time(rig):
    rig.screen.gate.clear()
    for _ in range(5):
        rig.watcher.look()
        await asyncio.sleep(0.01)
    assert rig.screen.grabs == 1
    rig.screen.gate.set()
    await asyncio.sleep(0.05)
    assert rig.screen.grabs == 1  # those asked for meanwhile are not made up for


async def test_says_so_after_two_seconds_of_failures(rig):
    await rig.look()
    rig.screen.failing = True
    await rig.look()
    rig.now = 1.9
    await rig.look()
    assert rig.told == [(True, False)]
    rig.now = 2.0
    await rig.look()
    assert rig.told == [(True, False), (False, False)]
    rig.screen.failing = False
    await rig.look()
    assert rig.told[-1] == (True, False)
    assert len(rig.bridge.taken) == 4


async def test_says_so_when_it_never_worked(rig):
    rig.screen.failing = True
    await rig.look()
    rig.now = 2.5
    await rig.look()
    assert rig.told == [(False, False)]


async def test_another_output(rig):
    assert not rig.watcher.many
    await rig.look()
    rig.screen.outputs = 2
    await rig.look()
    assert rig.watcher.many
    assert rig.told[-1] == (True, True)
    rig.screen.outputs, rig.screen.failing = 1, True
    await rig.look()
    assert not rig.watcher.many


async def test_takes_the_monitor_that_is_worked_on(rig):
    rig.screen.outputs = 2
    for shown in ("HDMI-A-1", "eDP-1"):
        rig.bridge.shown = shown
        await rig.look()
    assert rig.screen.wanted == rig.bridge.screens == ["HDMI-A-1", "eDP-1"]
    assert rig.told == [(True, False)]  # so control may be on


async def test_a_monitor_plugged_in_during_the_picture(rig):
    """The picture was of the only one; by its end it is known how the two lie."""
    await rig.look()
    grab = rig.screen.grab

    def plugged(read, output):
        rig.screen.outputs, rig.bridge.shown = 2, "HDMI-A-1"
        return grab(read, output)

    rig.screen.grab = plugged
    await rig.look()
    assert rig.told == [(True, False)] and not rig.watcher.many


async def test_an_unexpected_error_is_a_failure_too(rig, caplog):
    rig.screen.grab = lambda read, output: 1 // 0
    await rig.look()
    assert not rig.task.done()
    assert "ZeroDivisionError" in caplog.text


async def test_the_end_interrupts_a_picture_and_lets_go(rig):
    rig.screen.gate.clear()
    rig.watcher.look()
    await asyncio.sleep(0.02)
    rig.task.cancel()
    await asyncio.gather(rig.task, return_exceptions=True)
    assert rig.screen.ended.is_set()
    assert await asyncio.to_thread(rig.screen.closed.wait, 5)
    assert rig.bridge.taken == []
    rig.watcher.look()
    await asyncio.sleep(0.02)
    assert rig.screen.grabs == 1


async def test_ended_before_it_began():
    screen = FakeScreen()
    task = asyncio.create_task(Watcher(screen, FakeBridge(), print).run())
    task.cancel()
    await asyncio.gather(task, return_exceptions=True)
    assert screen.grabs == 0
