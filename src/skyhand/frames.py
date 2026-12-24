"""Pictures of the screen, and whether two of them differ around a point."""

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


class Shot(NamedTuple):
    jpeg: bytes
    overview: bytes | None  # None if the page sent none


def changed_at(old: bytes, new: bytes, x: int, y: int) -> bool:
    """Whether two overviews differ around a point, given in 0-1000 as the model does."""
    column, row = x * (WIDTH - 1) // 1000, y * (HEIGHT - 1) // 1000
    left, right = max(0, column - _REACH_X), min(WIDTH, column + _REACH_X + 1)
    changed = 0
    for line in range(max(0, row - _REACH_Y), min(HEIGHT, row + _REACH_Y + 1)):
        start, end = line * WIDTH + left, line * WIDTH + right
        changed += sum(
            abs(a - b) >= _MIN_DIFFERENCE
            for a, b in zip(old[start:end], new[start:end], strict=True)
        )
        if changed > _MAX_CHANGED:
            return True
    return False
