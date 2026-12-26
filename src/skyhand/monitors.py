"""The monitors when there are several: which one is worked on, and which one has the pointer.

Skyhand looks at one at a time. On COSMIC absolute motion lands on the output that has the
pointer, whichever that is, and only relative motion goes from one to another: hence step().

Two things here are read from cosmic-comp's source and wait for scripts/try_monitors.py: that
such steps cross, and that a new cursor session tells at once whether the pointer is there.
"""

import struct
from collections.abc import Callable, Iterator, Sequence
from contextlib import contextmanager
from itertools import combinations
from pathlib import Path
from typing import ClassVar, NamedTuple

from .wayland import COPY, SOURCES, Missing, OutputWire
from .windows import Listener, NotSent

_XDG_OUTPUTS = "zxdg_output_manager_v1"
_ROUNDED = 2  # fractional scales leave neighbours so far apart, or one over the other
_DOOR = 20  # the shortest side shared by two monitors through which the pointer is sent
_INSIDE = 10  # how far from that side it starts, and is thought to come out


class OffScreen(NotSent):
    """The pointer is not on the monitor that the model sees, or that cannot be told."""

    def __init__(self):
        super().__init__(
            "nothing was pressed: the pointer did not stay on the screen that you see. Try once "
            "more, then tell the user"
        )


class Monitor(NamedTuple):
    """An output, in the space that the compositor lays them all out in."""

    name: str  # the compositor's
    x: int
    y: int
    width: int
    height: int


class Spot(NamedTuple):
    """Where the pointer is: the output, and how far across and down, from 0 to 1000."""

    name: str
    x: int
    y: int


class Step(NamedTuple):
    """How to get to the next monitor. Points are from 0 to 1 across theirs."""

    door: tuple[float, float]  # where to start, right before the shared side
    push: tuple[int, int]  # the direction then
    entry: tuple[float, float]  # about where the pointer comes out


def places(layout: Sequence[Monitor]) -> dict[str, str]:
    """What each is called, by its name. Empty if they cannot be told apart, or need not be."""
    if len(layout) < 2 or len({m.name for m in layout}) < len(layout):
        return {}
    if any(not m.name or m.width <= 0 or m.height <= 0 for m in layout):
        return {}
    beside = [_apart(a.x, a.width, b.x, b.width) for a, b in combinations(layout, 2)]
    above = [_apart(a.y, a.height, b.y, b.height) for a, b in combinations(layout, 2)]
    if not all(x or y for x, y in zip(beside, above, strict=True)):
        return {}
    if all(beside) and len(layout) <= 3:
        ordered, words = sorted(layout, key=lambda m: m.x), ("left", "middle", "right")
    elif all(above) and len(layout) <= 3:
        ordered, words = sorted(layout, key=lambda m: m.y), ("top", "middle", "bottom")
    else:
        ordered = sorted(layout, key=lambda m: (m.y, m.x))
        words = [str(n + 1) for n in range(len(layout))]
    if len(layout) == 2:
        words = words[0], words[-1]
    called = {m.name: word for m, word in zip(ordered, words, strict=True)}
    return {m.name: called[m.name] for m in layout}


def step(layout: Sequence[Monitor], start: str, goal: str) -> Step | None:
    """The first step of the shortest way, or None if there is none."""
    known = {m.name: m for m in layout}
    if start not in known or goal not in known:
        return None
    reached, ways = {start}, [(known[start], None)]
    while ways:
        here, first = ways.pop(0)
        for there in layout:
            if there.name in reached or not (found := _neighbour(here, there)):
                continue
            if there.name == goal:
                return first or found
            reached.add(there.name)
            ways.append((there, first or found))
    return None


def _apart(start: int, length: int, other: int, its_length: int) -> bool:
    return start + length <= other + _ROUNDED or other + its_length <= start + _ROUNDED


def _shared(start: int, length: int, other: int, its_length: int) -> float | None:
    """The middle of what two monitors have in common along one side."""
    low, high = max(start, other), min(start + length, other + its_length)
    return (low + high) / 2 if high - low >= _DOOR else None


def _neighbour(a: Monitor, b: Monitor) -> Step | None:
    def inside(m: Monitor, x: float, y: float) -> tuple[float, float]:
        return (x - m.x) / m.width, (y - m.y) / m.height

    if (y := _shared(a.y, a.height, b.y, b.height)) is not None:
        if abs(a.x + a.width - b.x) <= _ROUNDED:
            door, entry = (a.x + a.width - _INSIDE, y), (b.x + _INSIDE, y)
            return Step(inside(a, *door), (1, 0), inside(b, *entry))
        if abs(b.x + b.width - a.x) <= _ROUNDED:
            door, entry = (a.x + _INSIDE, y), (b.x + b.width - _INSIDE, y)
            return Step(inside(a, *door), (-1, 0), inside(b, *entry))
    if (x := _shared(a.x, a.width, b.x, b.width)) is not None:
        if abs(a.y + a.height - b.y) <= _ROUNDED:
            door, entry = (x, a.y + a.height - _INSIDE), (x, b.y + _INSIDE)
            return Step(inside(a, *door), (0, 1), inside(b, *entry))
        if abs(b.y + b.height - a.y) <= _ROUNDED:
            door, entry = (x, a.y + _INSIDE), (x, b.y + b.height - _INSIDE)
            return Step(inside(a, *door), (0, -1), inside(b, *entry))
    return None


class _Output:
    def __init__(self):
        self.told: dict[str, tuple[int, int]] = {}
        self.known: dict[str, tuple[int, int]] = {}  # the same, once all of it has come


# Only COSMIC moves an absolute pointer within one output. Elsewhere it may span them all, and
# being on the right monitor would not mean being at the right point of it.
_COSMIC = "zcosmic_toplevel_info_v1"


class _Desk(OutputWire):
    needed: ClassVar = {COPY: 1, SOURCES: 1, "wl_seat": 1, _XDG_OUTPUTS: 3}

    def __init__(self, deadline: float):
        super().__init__(deadline)
        self._described: dict[int, _Output] = {}  # by the output's object
        self._sources: dict[int, tuple[int, int]] = {}  # xdg_output and source, by the same
        self._pointer = 0

    def begin(self) -> None:
        super().begin()
        if _COSMIC not in self._globals:
            raise Missing(f"no {_COSMIC}")
        self._pointer = self._new()
        self._send(self._bound["wl_seat"], 0, struct.pack("=I", self._pointer))
        for name in list(self.outputs):
            self._describe(name)
        self.round_trip()

    @property
    def layout(self) -> tuple[Monitor, ...] | None:
        """All the outputs, or None while that is not known of one."""
        found = []
        for number, output in self._described.items():
            name, known = self.output_names.get(number), output.known
            if not name or not {"at", "size", "mode"} <= known.keys():
                return None
            found.append(Monitor(name, *known["at"], *known["size"]))
        return tuple(sorted(found))

    def locate(self, answer: Callable[[list[Spot]], None]) -> None:
        """Say on which outputs the pointer is.

        In new sessions each time: one that is open does not hear of every way that the
        compositor itself moves the pointer.
        """
        at: dict[int, tuple[int, int]] = {}
        sessions = []

        def listen(number: int) -> Callable[[int, bytes], None]:
            def on_event(opcode: int, body: bytes) -> None:
                if opcode == 1:
                    at.pop(number, None)
                elif opcode == 2:
                    at[number] = struct.unpack("=ii", body)

            return on_event

        for number, (_, source) in self._sources.items():
            session = self._new(listen(number))
            sessions.append(session)
            self._send(self._bound[COPY], 1, struct.pack("=III", session, source, self._pointer))

        def done() -> None:
            for session in sessions:
                self._destroy(session, 0)
            answer([spot for number, point in at.items() if (spot := self._spot(number, *point))])

        self.sync(done)

    def _spot(self, number: int, x: int, y: int) -> Spot | None:
        if number not in self._described or number not in self.output_names:
            return None
        width, height = self._described[number].known.get("mode", (0, 0))
        if not (width > 0 and height > 0):
            return None
        return Spot(self.output_names[number], x * 1000 // width, y * 1000 // height)

    def _describe(self, name: int) -> None:
        number = self._bind_output(name)
        output = self._described[number] = _Output()

        def on_xdg(opcode: int, body: bytes) -> None:
            if opcode in (0, 1):
                output.told["at" if opcode == 0 else "size"] = struct.unpack("=ii", body)

        xdg = self._new(on_xdg)
        self._send(self._bound[_XDG_OUTPUTS], 1, struct.pack("=II", xdg, number))
        source = self._new()
        self._send(self._bound[SOURCES], 0, struct.pack("=II", source, number))
        self._sources[number] = xdg, source

    def _on_output(self, number: int, opcode: int, body: bytes) -> None:
        super()._on_output(number, opcode, body)
        if output := self._described.get(number):
            if opcode == 1 and struct.unpack_from("=I", body)[0] & 1:
                output.told["mode"] = struct.unpack_from("=ii", body, 4)
            elif opcode == 2:  # all that belongs together has come
                output.known = dict(output.told)

    def _on_global(self, name: int, interface: str, version: int) -> None:
        super()._on_global(name, interface, version)
        if interface == "wl_output" and self._pointer:
            self._describe(name)

    def _on_global_gone(self, name: int) -> None:
        number = self._output_objects.get(name)
        super()._on_global_gone(name)
        self._described.pop(number, None)
        for thing in self._sources.pop(number, ()):
            self._destroy(thing, 0)


class Monitors:
    """Which of several monitors is worked on. Belongs to the event loop."""

    def __init__(self, path: Path | None):
        self._listener = Listener(path, _Desk, self._compare)
        self.on_change: Callable[[], None] = lambda: None
        self._forget()

    def _forget(self) -> None:
        # The name of the one worked on. None if there is one only, or if it is not known how
        # they lie: then nothing here applies, and with several the server allows no control.
        self.current: str | None = None
        self.places: dict[str, str] = {}  # what each is called, by its name
        self._layout: tuple[Monitor, ...] | None = None
        self._pointer_on: str | None = None  # as last seen; None: nowhere yet
        self._holds = 0
        self._look_anew = False

    async def open(self) -> None:
        if await self._listener.open():
            self._compare()

    def close(self) -> None:
        self._listener.close()
        self._listener.look_again()
        self._forget()

    @property
    def layout(self) -> tuple[Monitor, ...]:
        return self._layout or ()

    @property
    def place(self) -> str | None:
        """What the current one is called."""
        return self.places.get(self.current)

    @property
    def words(self) -> list[str]:
        """What they are all called; none if there is nothing to choose."""
        return list(self.places.values())

    def called(self, word: str) -> str | None:
        """The name of the one that is called so."""
        return next((name for name, place in self.places.items() if place == word), None)

    async def pointer(self) -> Spot | None:
        """Where the pointer is now, or None if that is not known for sure."""
        if not await self._listener.open():
            return None
        self._compare()  # with what was known before a lost connection
        answers: list[list[Spot]] = []
        self._listener.ask(lambda wire: wire.locate(answers.append))
        if not await self._listener.sync() or not answers or len(answers[0]) != 1:
            return None
        return answers[0][0]

    async def is_here(self) -> bool:
        """Whether the pointer is surely on the current one."""
        spot = await self.pointer()
        return spot is not None and spot.name == self.current

    def step(self, start: str, goal: str) -> Step | None:
        return step(self._layout or (), start, goal)

    async def follow(self) -> bool:
        """Go to the monitor that the user has moved the pointer to. Whether it is another."""
        if self.current is None or self._holds:
            return False
        spot = await self.pointer()
        if spot is None or self._holds or spot.name not in self.places:
            return False
        before, self._pointer_on = self._pointer_on, spot.name
        anew, self._look_anew = self._look_anew, False
        if anew or spot.name in (before, self.current):
            return False
        self.current = spot.name
        return True

    @contextmanager
    def held(self) -> Iterator[None]:
        """Stay on the current one meanwhile, and do not follow the pointer to where it is then:
        an action moves it, and the user moves it to answer a request.
        """
        self._holds += 1
        try:
            yield
        finally:
            self._holds = max(0, self._holds - 1)
            self._look_anew = True

    def _compare(self) -> None:
        if wire := self._listener.wire:
            self._take_in(wire.layout, len(wire.outputs))

    def _take_in(self, now: tuple[Monitor, ...] | None, count: int) -> None:
        """Note how the monitors lie, and tell if that has changed and there are several."""
        before = self._layout
        if now == before:
            return
        self._layout = now
        if now is not None:
            self.places = places(now)
            if self.current not in self.places:
                self.current = next(iter(self.places), None)
                self._pointer_on = None
        if before is not None and max(len(before), count) > 1:
            self.on_change()
