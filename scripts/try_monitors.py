"""Try on the real desktop what working on several monitors rests on. For the maintainer.

It moves the real pointer between the monitors for about a minute. It clicks nothing, types
nothing and takes no pictures. Turn on both monitors first, and keep your hands off the mouse.
"""

import argparse
import asyncio
import os
import sys
from collections.abc import Callable
from contextlib import suppress
from itertools import permutations

from evdev.uinput import UInputError

from skyhand.input import Desktop, open_desktop
from skyhand.monitors import Monitors, OffScreen
from skyhand.wayland import socket_path
from skyhand.windows import Unknown, Windows

# Tool coordinates: 0..1000 across a monitor. Where each crossing starts, and where it goes on.
_STARTS = ((500, 500), (10, 10), (990, 10), (10, 990), (990, 990))
_TARGETS = ((250, 250), (750, 750))
_NEAR = 5  # per mille


async def _lands(desktop: Desktop, point: tuple[int, int]) -> str:
    """Send the pointer there; what went wrong, or nothing."""
    monitors = desktop.monitors
    try:
        await desktop.move(*point)
    except OffScreen:
        spot = await monitors.pointer()
        return f"the pointer is on {spot.name if spot else 'no monitor for sure'}"
    spot = await monitors.pointer()
    if spot is None or spot.name != monitors.current:
        return "the pointer did not stay"
    if max(abs(spot.x - point[0]), abs(spot.y - point[1])) > _NEAR:
        return f"it was sent to {point} and is at ({spot.x}, {spot.y})"
    return ""


async def _crosses(desktop: Desktop, start: str, goal: str, point: tuple[int, int]) -> str:
    monitors = desktop.monitors
    try:
        await desktop.switch_screen(monitors.places[start])
    except OffScreen:
        return f"it did not get to {start} to begin with"
    if problem := await _lands(desktop, point):
        return f"at the start, on {start}: {problem}"
    try:
        await desktop.switch_screen(monitors.places[goal])
    except OffScreen:
        return "the steps did not cross"
    for target in _TARGETS:
        if problem := await _lands(desktop, target):
            return f"after crossing: {problem}"
    return ""


async def trial(desktop: Desktop, say: Callable[[str], None]) -> bool:
    monitors = desktop.monitors
    await monitors.open()
    if not monitors.current:
        say(
            "Nothing was tried: this needs both monitors on, on COSMIC, side by side or one above "
            "the other (not mirrored)."
        )
        return False
    for monitor in monitors.layout:
        say(
            f"{monitor.name}, called {monitors.places[monitor.name]!r}: {monitor.width}x"
            f"{monitor.height} at {monitor.x},{monitor.y}"
        )
    spot = await monitors.pointer()
    if spot is None:  # it may be on an edge
        with suppress(OffScreen):
            await desktop.move(500, 500)
        spot = await monitors.pointer()
    if spot is None:
        say("FAIL  the compositor does not say which monitor has the pointer")
        say("VERDICT: FAIL. Control has to stay off with several monitors.")
        return False
    say(f"ok    the pointer is on {spot.name}. Is that right?")
    failed = 0
    for start, goal in permutations(monitors.places, 2):
        for point in _STARTS:
            problem = await _crosses(desktop, start, goal, point)
            failed += bool(problem)
            way = f"{start} {point} -> {goal}"
            say(f"FAIL  {way}: {problem}" if problem else f"ok    {way}")
    with suppress(Unknown):
        on = [name for name in monitors.places if await desktop.windows.is_on(name)]
        say(f"The active window is on {on[0] if on else 'no monitor for sure'}. Is that right?")
    if failed:
        say(f"VERDICT: FAIL, {failed} crossings. Do not turn control on with several monitors.")
    else:
        say("VERDICT: PASS. The pointer crosses, lands where it is sent, and its monitor is known.")
        say("The answers to the two questions above must be right too.")
    return not failed


async def _try(desktop: Desktop) -> bool:
    try:
        return await trial(desktop, lambda text: print(text, flush=True))
    finally:
        desktop.monitors.close()
        desktop.windows.close()


def main() -> None:
    argparse.ArgumentParser(description=__doc__).parse_args()  # exits on --help, before any device
    path = socket_path(os.environ)
    try:
        desktop = open_desktop(Windows(path), Monitors(path))
    except (PermissionError, UInputError):
        sys.exit('Cannot open /dev/uinput. See "Access to uinput" in the README.')
    try:
        passed = asyncio.run(_try(desktop))
    except KeyboardInterrupt:
        sys.exit(130)
    finally:
        desktop.close()
    sys.exit(0 if passed else 1)


if __name__ == "__main__":
    main()
