"""Move the real pointer to five points, to check the uinput mapping by eye."""

import argparse
import asyncio
import sys

from evdev.uinput import UInputError

from skyhand.input import Desktop, open_desktop

# Tool coordinates: 0..1000 across the screen, origin at the top left.
_TARGETS = ((100, 100), (900, 100), (500, 500), (100, 900), (900, 900))
_GAP = 2


async def _visit(desktop: Desktop) -> None:
    for x, y in _TARGETS:
        await asyncio.sleep(_GAP)
        print(f"Di chuột tới x={x}, y={y} ({x / 10:g}% ngang, {y / 10:g}% dọc)", flush=True)
        await desktop.move(x, y)


def main() -> None:
    argparse.ArgumentParser(
        description="Di chuột thật tới 5 điểm, cách nhau 2 giây, không bấm gì. "
                    "Cần quyền ghi /dev/uinput. Ctrl+C để dừng.",
    ).parse_args()  # exits on --help, before any device exists
    try:
        desktop = open_desktop()
    except (PermissionError, UInputError):
        sys.exit("Không mở được /dev/uinput. Xem mục cấp quyền uinput trong README.")
    try:
        asyncio.run(_visit(desktop))
    except KeyboardInterrupt:
        sys.exit(130)
    finally:
        desktop.close()


if __name__ == "__main__":
    main()
