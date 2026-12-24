"""Pictures of the screen, and whether two of them differ around a point."""

import math
from typing import NamedTuple

# The page sends each frame small and grey as well, a byte a pixel, whatever the
# screen's shape: comparing JPEGs would take an image library.
WIDTH, HEIGHT = 384, 216
SIZE = WIDTH * HEIGHT
# Around a click: about 95 pixels to each side and 50 up and down in the picture
# the model gets, enough for the label of a button.
_REACH_X, _REACH_Y = 24, 13
# Measured in Chromium with 16 px labels on a 1920x1080 screen: unchanged, 0 pixels;
# a text cursor, 4 to 6; the mouse pointer, 8; one short word for another, 12 to 28.
_MIN_DIFFERENCE = 8
_MAX_CHANGED = 8


# What the page cuts out of the picture around a target, in the picture's pixels:
# TargetPicture.tsx has the same sizes.
CLICK_CROP = (384, 200)
DRAG_CROP = (192, 192)  # at each end
_SIZE_MARKERS = {*range(0xC0, 0xD0)} - {0xC4, 0xC8, 0xCC}


class Shot(NamedTuple):
    jpeg: bytes
    overview: bytes | None  # None if the page sent none


def changed_at(old: bytes, new: bytes, x: int, y: int) -> bool:
    """Whether two overviews differ around a point, given in 0-1000 as the model does."""
    column, row = x * (WIDTH - 1) // 1000, y * (HEIGHT - 1) // 1000
    return _changed(
        old,
        new,
        (max(0, column - _REACH_X), min(WIDTH, column + _REACH_X + 1)),
        (max(0, row - _REACH_Y), min(HEIGHT, row + _REACH_Y + 1)),
    )


def changed_in_crop(old: Shot, new: Shot, x: int, y: int, crop: tuple[int, int]) -> bool:
    """Whether anything differs in what the user was shown of `old` around a point."""
    # Unreadable, the whole screen counts: more than was shown, never less.
    width, height = _size(old.jpeg) or crop
    columns = _cut(x, width, crop[0], WIDTH)
    return _changed(old.overview, new.overview, columns, _cut(y, height, crop[1], HEIGHT))


def _cut(at: int, size: int, length: int, scaled: int) -> tuple[int, int]:
    """The page's cut-out along one side, in overview pixels and rounded outwards."""
    start = max(0, min(at * size / 1000 - length / 2, size - length))
    end = min(size, start + length)
    return math.floor(start * scaled / size), math.ceil(end * scaled / size)


def _size(jpeg: bytes) -> tuple[int, int] | None:
    """Width and height, from the JPEG's header."""
    at = 2
    while len(jpeg) >= at + 9 and jpeg[at] == 0xFF:
        if jpeg[at + 1] in _SIZE_MARKERS:
            height, width = (int.from_bytes(jpeg[at + n : at + n + 2]) for n in (5, 7))
            return (width, height) if width and height else None
        at += 2 + int.from_bytes(jpeg[at + 2 : at + 4])
    return None


def _changed(old: bytes, new: bytes, columns: tuple[int, int], rows: tuple[int, int]) -> bool:
    (left, right), changed = columns, 0
    for line in range(*rows):
        start, end = line * WIDTH + left, line * WIDTH + right
        changed += sum(
            abs(a - b) >= _MIN_DIFFERENCE
            for a, b in zip(old[start:end], new[start:end], strict=True)
        )
        if changed > _MAX_CHANGED:
            return True
    return False
