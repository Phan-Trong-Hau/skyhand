import re
from pathlib import Path

import pytest

from skyhand.frames import (
    CLICK_CROP,
    DRAG_CROP,
    HEIGHT,
    SIZE,
    WIDTH,
    Shot,
    changed_at,
    changed_in_crop,
)

BLANK = bytes([200]) * SIZE


def drawn(column, row, width, height, shade=0):
    """A blank overview with one box on it."""
    picture = bytearray(BLANK)
    for line in range(row, row + height):
        picture[line * WIDTH + column : line * WIDTH + column + width] = bytes([shade]) * width
    return bytes(picture)


@pytest.mark.parametrize(
    "new,changed",
    [
        (BLANK, False),
        (drawn(190, 106, 5, 3), True),  # a short word
        (drawn(192, 105, 1, 6), False),  # a blinking text cursor
        (drawn(185, 100, 20, 10, shade=194), False),  # hardly visible
        (drawn(0, 0, WIDTH, 80), False),  # far from the click
        (drawn(230, 100, 50, 20), False),
        (drawn(0, 0, WIDTH, HEIGHT), True),
    ],
)
def test_changes_count_only_around_the_point(new, changed):
    assert changed_at(BLANK, new, 500, 500) is changed
    assert changed_at(new, BLANK, 500, 500) is changed


@pytest.mark.parametrize("x,y,column,row", [(0, 0, 0, 0), (1000, 1000, WIDTH - 5, HEIGHT - 3)])
def test_the_edges_of_the_screen(x, y, column, row):
    assert changed_at(BLANK, drawn(column, row, 5, 3), x, y)
    assert not changed_at(BLANK, BLANK, x, y)


def jpeg(width, height):
    """The start of a JPEG as a browser writes it: JFIF, a table, then the size."""
    size = height.to_bytes(2, "big") + width.to_bytes(2, "big")
    app0, table = b"\xff\xe0\x00\x04ab", b"\xff\xdb\x00\x05\xff\xc0\x00"
    return b"\xff\xd8" + app0 + table + b"\xff\xc0\x00\x11\x08" + size + b"\x03" + bytes(9)


def test_the_page_cuts_out_what_is_compared():
    page = Path(__file__).parents[1] / "web/src/components/TargetPicture.tsx"
    sizes = re.findall(r"= \[(\d+), (\d+)\] as const", page.read_text())
    assert [tuple(map(int, size)) for size in sizes] == [CLICK_CROP, DRAG_CROP]


# In a 1536x864 picture, 4 pixels of it are one of the overview's.
@pytest.mark.parametrize(
    "size,crop,at,box,changed",
    [
        ((1536, 864), CLICK_CROP, (500, 500), (190, 84, 5, 3), True),  # 92 px above
        ((1536, 864), CLICK_CROP, (500, 500), (220, 106, 5, 3), True),  # 112 px right
        ((1536, 864), CLICK_CROP, (500, 500), (145, 84, 5, 3), True),  # the corners
        ((1536, 864), CLICK_CROP, (500, 500), (235, 130, 5, 3), True),
        ((1536, 864), CLICK_CROP, (500, 500), (190, 76, 5, 3), False),  # outside
        ((1536, 864), CLICK_CROP, (500, 500), (245, 106, 5, 3), False),
        ((1536, 864), DRAG_CROP, (500, 500), (190, 84, 5, 3), True),
        ((1536, 864), DRAG_CROP, (500, 500), (220, 106, 5, 3), False),
        ((1536, 864), CLICK_CROP, (0, 1000), (85, 170, 5, 3), True),  # moved to stay on screen
        ((1536, 864), CLICK_CROP, (0, 1000), (85, 155, 5, 3), False),
        ((768, 432), CLICK_CROP, (500, 500), (100, 60, 5, 3), True),  # a larger part
        ((300, 150), CLICK_CROP, (500, 500), (0, 0, 5, 3), True),  # all of it
    ],
)
def test_the_whole_cut_out_is_compared(size, crop, at, box, changed):
    old = Shot(jpeg(*size), BLANK)
    assert changed_in_crop(old, Shot(jpeg(*size), drawn(*box)), *at, crop) is changed
    assert not changed_in_crop(old, old, *at, crop)


@pytest.mark.parametrize(
    "broken", [b"", b"\xff\xd8\xff", b"\xff\xd8\xff\xe0\x00\x00", jpeg(0, 9)[:30], jpeg(5, 5)[:20]]
)
def test_without_a_size_the_whole_screen_is_compared(broken):
    far = drawn(0, 0, 5, 3)
    assert changed_in_crop(Shot(broken, BLANK), Shot(broken, far), 500, 500, CLICK_CROP)
