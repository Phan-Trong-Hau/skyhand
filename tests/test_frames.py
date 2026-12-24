import pytest

from skyhand.frames import HEIGHT, SIZE, WIDTH, changed_at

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
