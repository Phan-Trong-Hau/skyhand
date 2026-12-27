"""Pictures of the screen, and whether two of them differ around a point."""

import math
from typing import NamedTuple

# The page sends each frame small and grey as well, a byte a pixel, whatever the
# screen's shape: comparing JPEGs would take an image library.
WIDTH, HEIGHT = 384, 216
SIZE = WIDTH * HEIGHT
# Measured in Chromium with 16 px labels on a 1920x1080 screen: unchanged, 0 pixels;
# a text cursor, 4 to 6; the mouse pointer, 8; one short word for another, 12 to 28.
_MIN_DIFFERENCE = 8
_MAX_CHANGED = 8
# Of the whole screen: the pointer too may have moved, from one place to another.
_MAX_CHANGED_ANYWHERE = 16
# What the user is shown around a target, and what is compared before the click: the same,
# so nothing on the sheet can change unnoticed. TargetPicture.tsx has the same sizes. Not
# larger, or skyhand's own window, which never stands still, is too often in it.
CUT_WIDTH, CUT_HEIGHT = 60, 30
# For a click nobody approves, only whether something else now covers the target. Of these
# pixels a spinner, new title, hover, pointer or cursor changes up to a fifth this much, a
# harsh change of a window's shade half, a window on top or a target that moved over 80 %.
_NEAR_X, _NEAR_Y = 8, 4
_STRONG_DIFFERENCE = 24
_COVERED = 0.65


class Shot(NamedTuple):
    jpeg: bytes
    overview: bytes | None  # None if the page sent none
    after: float = -math.inf  # grabbed later than this, by the bridge's clock
    screen: str | None = None  # the monitor that it shows, if there are several


def changed_at(old: bytes, new: bytes, x: int, y: int) -> bool:
    """Whether what the user is shown around a point differs; x and y are 0-1000, as the model's."""
    columns, rows = _cut(x, WIDTH, CUT_WIDTH), _cut(y, HEIGHT, CUT_HEIGHT)
    return _count(old, new, columns, rows, _MIN_DIFFERENCE) > _MAX_CHANGED


def changed(old: bytes, new: bytes) -> bool:
    """Whether anything on the screen differs, but for a pointer or text cursor."""
    differing = _count(old, new, range(WIDTH), range(HEIGHT), _MIN_DIFFERENCE)
    return differing > _MAX_CHANGED_ANYWHERE


def same(old: bytes, new: bytes) -> bool:
    """Whether not even one pixel differs: then the new picture tells the model nothing."""
    return old == new or all(abs(a - b) < _MIN_DIFFERENCE for a, b in zip(old, new, strict=True))


def covered_at(old: bytes, new: bytes, x: int, y: int) -> bool:
    """Whether a point now shows something else altogether."""
    column, row = x * (WIDTH - 1) // 1000, y * (HEIGHT - 1) // 1000
    columns = range(max(0, column - _NEAR_X), min(WIDTH, column + _NEAR_X + 1))
    rows = range(max(0, row - _NEAR_Y), min(HEIGHT, row + _NEAR_Y + 1))
    changed = _count(old, new, columns, rows, _STRONG_DIFFERENCE)
    return changed > _COVERED * len(columns) * len(rows)


def _cut(at: int, size: int, length: int) -> range:
    """The page's cut-out along one side: around the point, but on the screen. Rounded outwards."""
    start = max(0, min(at * size / 1000 - length / 2, size - length))
    return range(math.floor(start), math.ceil(start + length))


def _count(old: bytes, new: bytes, columns: range, rows: range, difference: int) -> int:
    changed = 0
    for row in rows:
        start, end = row * WIDTH + columns.start, row * WIDTH + columns.stop
        before, after = old[start:end], new[start:end]
        if before != after:
            changed += sum(abs(a - b) >= difference for a, b in zip(before, after, strict=True))
    return changed
