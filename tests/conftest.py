import pytest
from fakes import FakeDevice, FakeWindows

from skyhand.input import Desktop


class Rig:
    """A Desktop on fake devices; set `hook` to act during a sleep."""

    def __init__(self):
        self.log = []
        self.ptr, self.kbd, self.wheel = (FakeDevice(self.log) for _ in range(3))
        self.clip: list[str] = []
        self.sleeps: list[float] = []
        self.hook = lambda: None
        self.windows = FakeWindows()
        self.desktop = Desktop(
            self.ptr,
            self.kbd,
            self.copy,
            sleep=self.sleep,
            wheel=self.wheel,
            windows=self.windows,
            launch=self.launch,
        )
        self.launched: list[tuple[str, ...]] = []
        self.opens = None  # (app id, window) that shows up once something is launched

    async def copy(self, text):
        self.clip.append(text)

    async def launch(self, command):
        self.launched.append(command)
        if self.opens:
            app_id, window = self.opens
            self.windows.apps[app_id] = window

    async def sleep(self, seconds):
        self.sleeps.append(seconds)
        self.hook()


@pytest.fixture
def rig():
    return Rig()
