import re
from pathlib import Path

import pytest

from skyhand.frames import (
    CUT_HEIGHT,
    CUT_WIDTH,
    HEIGHT,
    SIZE,
    WIDTH,
    changed,
    changed_at,
    covered_at,
    same,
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


@pytest.mark.parametrize(
    "x,y,left,top",
    [(500, 500, 162, 93), (0, 0, 0, 0), (1000, 1000, 324, 186), (550, 45, 181.2, 0)],
)
def test_all_the_user_is_shown_is_compared_and_no_more(x, y, left, top):
    right, bottom = left + CUT_WIDTH, top + CUT_HEIGHT
    for column in range(0, WIDTH - 2, 3):
        for row in (int(top), int(top) + 15, int(bottom) - 3):
            inside = column + 3 > left and column < right
            if left <= column and column + 3 <= right:
                assert changed_at(BLANK, drawn(column, row, 3, 3), x, y)
            elif not inside:
                assert not changed_at(BLANK, drawn(column, row, 3, 3), x, y)


def test_the_page_shows_the_same_part():
    page = Path(__file__).parents[1] / "web/src/components/TargetPicture.tsx"
    [share] = re.findall(r"= \[(\d+) / (\d+), (\d+) / (\d+)\] as const", page.read_text())
    assert [int(n) for n in share] == [CUT_WIDTH, WIDTH, CUT_HEIGHT, HEIGHT]


@pytest.mark.parametrize(
    "new,covered",
    [
        (BLANK, False),
        (drawn(190, 106, 4, 4), False),  # a spinner
        (drawn(180, 107, 40, 2), False),  # another title
        (drawn(0, 0, WIDTH, HEIGHT, shade=180), False),  # the window lost focus
        (drawn(150, 60, 100, 80), True),  # a window on top
        (drawn(150, 60, 100, 80, shade=170), True),
        (drawn(230, 60, 100, 80), False),  # beside it
    ],
)
def test_covered_means_something_else_is_there(new, covered):
    assert covered_at(BLANK, new, 500, 500) is covered


@pytest.mark.parametrize("x,y", [(0, 0), (1000, 1000)])
def test_covered_at_the_edges(x, y):
    assert covered_at(BLANK, bytes(SIZE), x, y) and not covered_at(BLANK, BLANK, x, y)


@pytest.mark.parametrize(
    ("new", "differs"),
    [
        (BLANK, False),
        (drawn(10, 10, 1, 6), False),  # a text cursor
        (drawn(10, 10, 4, 4), False),  # the pointer, where it was and where it is
        (drawn(10, 10, 7, 4), True),  # a word
        (drawn(0, 0, WIDTH, HEIGHT), True),
    ],
)
def test_changed_anywhere(new, differs):
    assert changed(BLANK, new) is differs


@pytest.mark.parametrize(
    "difference,alike", [(0, True), (7, True), (8, False), (-7, True), (-8, False)]
)
@pytest.mark.parametrize("at", [0, SIZE // 2, SIZE - 1])
def test_one_pixel_is_enough_for_another_picture(difference, alike, at):
    old = bytes([100]) * SIZE
    new = bytearray(old)
    new[at] += difference
    assert same(old, bytes(new)) is alike
