"""Stand-ins for uinput devices, so tests never send real input."""

from evdev import ecodes


class FakeDevice:
    def __init__(self, log=None):
        self.events: list[tuple[int, int, int]] = []
        self.log = log
        self.syns = 0
        self.closed = 0

    def write(self, etype: int, code: int, value: int) -> None:
        self.events.append((etype, code, value))
        if self.log is not None:
            self.log.append((etype, code, value))

    def syn(self) -> None:
        self.syns += 1

    def close(self) -> None:
        self.closed += 1


def names(events) -> list[str]:
    rendered = []
    for etype, code, value in events:
        name = ecodes.bytype[etype][code]
        if not isinstance(name, str):  # several names share one code
            name = next(n for n in ("BTN_LEFT", name[0]) if n in name)
        rendered.append(f"{name}:{value}" if etype == ecodes.EV_KEY else name)
    return rendered
