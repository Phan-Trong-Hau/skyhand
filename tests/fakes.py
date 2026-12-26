"""Stand-ins for uinput devices, so tests never send real input."""

from evdev import ecodes

from skyhand.apps import App
from skyhand.monitors import Monitor, Monitors, Spot
from skyhand.windows import APP_ID, HasFocus, Moved, OtherScreen, Unknown, UserIsThere, Window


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


def an_app(name="Notes", powerful=False) -> App:
    app_id = f"org.example.{name}"
    return App(
        id=app_id,
        name=name,
        names=(name,),
        generic=(),
        command=(f"/usr/bin/{name.casefold()}", "--new"),
        windows=frozenset({app_id.casefold()}),
        powerful=powerful,
    )


class FakeWindows:
    """The desktop's windows: skyhand's own is in sight, or not, over `under`."""

    def __init__(self):
        self.asked: list[str] = []
        self.clock = lambda: 0.0
        self.left_at = float("-inf")
        self._has_focus = False
        self.in_sight = self.stuck = False
        self.times_away = self.times_focused = 0
        self.others_focused = 0
        self.known = True
        self.taken = False  # the user has gone to it
        self.exists = False  # else show() has nothing to show
        self.under = None  # the active window, when skyhand's is not
        self.apps = {}  # app id -> its window
        self.output = "HDMI-A-1"  # that the active window is on
        self.obeys = True  # activate() works

    @property
    def has_focus(self) -> bool:
        return self._has_focus

    @has_focus.setter
    def has_focus(self, value: bool) -> None:
        if self._has_focus and not value:
            self.left_at = self.clock()
        self._has_focus = value

    @property
    def front(self):
        return self if self.has_focus else self.under

    async def open(self) -> bool:
        self.asked.append("open")
        return self.known

    async def active(self):
        return Window(APP_ID, "Skyhand") if self.has_focus else self.under

    async def leave(self, output: str | None = None) -> None:
        if self.has_focus:
            self.asked.append("leave")
            await self.step_aside()
            if self.has_focus:
                raise HasFocus
            raise Moved
        if output and not await self.is_on(output):
            raise OtherScreen

    async def focus(self):
        return self if self.has_focus else self.under

    async def is_on(self, output: str) -> bool:
        if not self.known:
            raise Unknown
        return not self.has_focus and self.output == output

    async def beside(self) -> bool:
        return self.in_sight and not self.has_focus

    async def user_is_there(self) -> bool:
        return self.taken

    def acting(self, on: bool, presses: bool = False) -> None:
        self.model_acting, self.model_presses = on, presses

    def hand_over(self) -> None:
        self.taken = False

    async def step_aside(self) -> None:
        if self.taken:
            raise UserIsThere
        if self.stuck or not self.in_sight:
            return
        self.asked.append("aside")
        self.times_away += 1
        self.in_sight = self.has_focus = False

    async def show(self, for_user: bool = False) -> None:
        self.asked.append("show")
        if self.exists and not self.has_focus:
            self.times_focused += 1
        self.in_sight = self.has_focus = self.exists

    async def find(self, app_ids):
        if not self.known:
            raise Unknown
        return next((window for app, window in self.apps.items() if app in app_ids), None)

    async def activate(self, window) -> bool:
        self.asked.append("activate")
        if self.obeys:
            self.has_focus, self.under = False, window
        return self.obeys

    def close(self) -> None:
        self.asked.append("close")


class FakeMonitors(Monitors):
    """Two of them, one above the other. The steps of `wheel` cross; the user sets `on`."""

    TOP, BOTTOM = Monitor("HDMI-A-1", 0, 0, 1920, 1080), Monitor("eDP-1", 0, 1080, 1920, 1080)

    def __init__(self, wheel, layout=(TOP, BOTTOM)):
        super().__init__(None)
        self.wheel, self.on, self.crosses = wheel, "HDMI-A-1", True
        self.arrange(layout)

    def arrange(self, layout):
        """As if one had been plugged or unplugged."""
        self.wanted = tuple(layout)
        if self._layout is not None:
            self._take_in(self.wanted, len(self.wanted))

    async def open(self) -> None:
        self._take_in(self.wanted, len(self.wanted))

    async def pointer(self):
        steps = [v for t, c, v in self.wheel.events if (t, c) == (ecodes.EV_REL, ecodes.REL_Y)]
        self.wheel.events.clear()
        if steps and self.crosses:
            self.on = "eDP-1" if steps[-1] > 0 else "HDMI-A-1"
        return self.on and Spot(self.on, 500, 500)
