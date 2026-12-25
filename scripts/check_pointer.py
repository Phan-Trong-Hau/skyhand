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
        print(f"Moving to x={x}, y={y} ({x / 10:g}% across, {y / 10:g}% down)", flush=True)
        await desktop.move(x, y)


def main() -> None:
    argparse.ArgumentParser(
        description="Move the real pointer to 5 points, 2 seconds apart, without clicking. "
        "Needs write access to /dev/uinput. Ctrl+C to stop.",
    ).parse_args()  # exits on --help, before any device exists
    try:
        desktop = open_desktop()
    except (PermissionError, UInputError):
        sys.exit('Cannot open /dev/uinput. See "Access to uinput" in the README.')
    try:
        asyncio.run(_visit(desktop))
    except KeyboardInterrupt:
        sys.exit(130)
    finally:
        desktop.close()


if __name__ == "__main__":
    main()
