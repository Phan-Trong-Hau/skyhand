"""Stand-ins for uinput devices, so tests never send real input."""

from evdev import ecodes

from skyhand.apps import App
from skyhand.windows import APP_ID, HasFocus, Moved, Unknown, UserIsThere, Window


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

    async def leave(self) -> None:
        if self.has_focus:
            self.asked.append("leave")
            await self.step_aside()
            if self.has_focus:
                raise HasFocus
            raise Moved

    async def focus(self):
        return self if self.has_focus else self.under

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
