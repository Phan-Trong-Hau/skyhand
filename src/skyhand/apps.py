"""The applications that are installed, by their .desktop entries, and starting one.

The model gives only a name. What runs is the command of an entry on the disk, without a
shell and without anything of the model's in it.
"""

import asyncio
import os
import re
import shlex
import shutil
import unicodedata
from collections.abc import Callable, Iterator, Mapping
from contextlib import suppress
from dataclasses import dataclass
from pathlib import Path

from .language import words
from .windows import APP_ID

_MAX_ENTRY = 256 * 1024  # bytes
_MIN_PART = 3  # letters: fewer are no part of a name to go by
_NAME = re.compile(r"(Generic)?Name(?:\[(?:en|vi)(?:_\w+)?\])?")
# Opening one of these gives the model no more than a click could: unasked, except in "ask".
_PLAIN = {
    "Audio",
    "AudioVideo",
    "Education",
    "Game",
    "Graphics",
    "Network",
    "Office",
    "Science",
    "Utility",
    "Video",
}
# These run commands, change the system or hold secrets, whatever else they are.
_POWERFUL = {
    "ConsoleOnly",
    "Debugger",
    "DesktopSettings",
    "Development",
    "Emulator",
    "HardwareSettings",
    "IDE",
    "PackageManager",
    "RemoteAccess",
    "Security",
    "Settings",
    "System",
    "TerminalEmulator",
}
# The same by name, as the categories are only what the entry says of itself.
_POWERFUL_NAMES = re.compile(
    r"term|konsole|console|kitty|alacritty|ghostty|\bfoot\b|tilix|guake|yakuake|tilda|shell"
)
# Their arguments decide what runs, and nobody has judged those.
_RUNNERS = re.compile(
    r"env|\w*sh|python[\d.]*|perl|ruby|node|java|pkexec|sudo|systemctl|xdg-open"
    # Wrappers: the program that really runs is among their arguments.
    r"|setsid|nohup|timeout|nice|ionice|stdbuf|busybox|systemd-run|script|flatpak-spawn|unshare|xargs"
)
# A unit of its own: the application outlives skyhand, and gets the session's environment
# instead of ours, which may hold the API key, and none of the limits of our service.
_LAUNCH = (
    "systemd-run",
    "--user",
    "--quiet",
    "--collect",
    "--slice=app.slice",
    "--service-type=exec",
    "--property=ExitType=cgroup",
    "--expand-environment=no",
    "--",
)
_LAUNCH_TIME = 5.0


@dataclass(frozen=True)
class App:
    id: str
    name: str
    names: tuple[str, ...]  # all that it goes by
    generic: tuple[str, ...]  # what it is, such as "Web Browser"
    command: tuple[str, ...]
    windows: frozenset[str]  # the app ids that its windows may have, in lower case
    powerful: bool  # so the user is asked below the "full" level


class NoSuchApp(LookupError):
    pass


class Ambiguous(LookupError):
    """More than one fits; `names` tells them apart."""

    def __init__(self, names: list[str]):
        super().__init__("ambiguous")
        self.names = names


def _is_protected(path: str) -> bool:
    """Whether only root can change the file: another may be the model's own work."""
    try:
        found = os.stat(path)
    except OSError:
        return False
    return found.st_uid == 0 and not found.st_mode & 0o022


class Apps:
    """Looks at the disk each time, as applications come and go."""

    def __init__(self, env: Mapping[str, str], protected: Callable[[str], bool] = _is_protected):
        self._env = env
        self._protected = protected

    def find(self, name: str) -> App:
        """The one application of that name. Raises NoSuchApp or Ambiguous.

        A whole name comes before whole words of one, and those before what it is.
        """
        said = _words(name)
        joined = "".join(said)
        if not joined:
            raise NoSuchApp
        installed = list(self.installed())

        def is_called(app: App) -> bool:
            labels = (*app.names, app.id, f"{app.name} {app.id}")
            return any(joined == "".join(_words(label)) for label in labels)

        def is_part(app: App) -> bool:
            return len(joined) >= _MIN_PART and any(
                set(said) <= set(_words(label)) for label in app.names
            )

        def is_kind(app: App) -> bool:
            return any(joined == "".join(_words(label)) for label in app.generic)

        for fits in (is_called, is_part, is_kind):
            found = [app for app in installed if fits(app)]
            if len(found) == 1:
                return found[0]
            if found:
                raise Ambiguous(_labels(found))
        raise NoSuchApp

    def installed(self) -> Iterator[App]:
        seen = {APP_ID}  # skyhand does not open itself
        for folder in self._folders():
            for path in sorted(folder.rglob("*.desktop")):
                app_id = "-".join(path.relative_to(folder).parts).removesuffix(".desktop")
                if app_id in seen:
                    continue
                seen.add(app_id)  # also if hidden or damaged: it stands for those below
                if app := self._read(path, app_id):
                    yield app

    def _folders(self) -> list[Path]:
        home = self._env.get("XDG_DATA_HOME") or str(Path.home() / ".local" / "share")
        shared = self._env.get("XDG_DATA_DIRS") or "/usr/local/share:/usr/share"
        folders = [Path(folder) for folder in (home, *shared.split(":"))]
        return [folder / "applications" for folder in folders if folder.is_absolute()]

    def _read(self, path: Path, app_id: str) -> App | None:
        try:
            entry = _entry(path)
            command = _command(entry["Exec"], entry["Name"], str(path))
        except (OSError, ValueError, LookupError):
            return None
        search = self._env.get("PATH")
        if not self._is_offered(entry, search):
            return None
        program = shutil.which(command[0], path=search)
        if not program or not os.path.isabs(program):
            return None
        labels = [(match, value) for key, value in entry.items() if (match := _NAME.fullmatch(key))]
        names = tuple(value for match, value in labels if not match[1])
        kinds = {kind for kind in entry.get("Categories", "").split(";") if kind}
        known = " ".join((app_id, *names, Path(program).name)).casefold()
        harmless = (
            kinds & _PLAIN
            and not kinds & _POWERFUL
            and not _POWERFUL_NAMES.search(known)
            and not _RUNNERS.fullmatch(Path(program).name)
            # flatpak run --command=bash starts that, not the application it names.
            and not any(argument.startswith("--command") for argument in command[1:])
            and self._protected(str(path))
            and self._protected(program)
        )
        windows = {app_id, entry.get("StartupWMClass", "")} - {""}
        return App(
            id=app_id,
            name=entry["Name"],
            names=names,
            generic=tuple(value for match, value in labels if match[1]),
            command=(program, *command[1:]),
            windows=frozenset(window.casefold() for window in windows),
            powerful=not harmless,
        )

    def _is_offered(self, entry: dict[str, str], search: str | None) -> bool:
        def on(key: str) -> bool:
            return entry.get(key, "false").casefold() not in ("false", "no", "0")

        if entry.get("Type") != "Application" or on("NoDisplay") or on("Hidden") or on("Terminal"):
            return False
        here = set(self._env.get("XDG_CURRENT_DESKTOP", "").split(":")) - {""}
        only, never = (set(entry.get(key, "").split(";")) for key in ("OnlyShowIn", "NotShowIn"))
        if (only - {""} and not only & here) or never & here:
            return False
        return "TryExec" not in entry or bool(shutil.which(entry["TryExec"], path=search))


def _entry(path: Path) -> dict[str, str]:
    """The keys of the file's main group."""
    with path.open("rb") as file:
        content = file.read(_MAX_ENTRY + 1)
    if len(content) > _MAX_ENTRY:
        raise ValueError("too big")
    entry: dict[str, str] = {}
    group = None
    for line in content.decode().splitlines():
        line = line.strip()
        if line.startswith("["):
            if group:
                break
            group = line == "[Desktop Entry]"
        elif group and "=" in line and not line.startswith("#"):
            key, value = line.split("=", 1)
            entry.setdefault(key.strip(), value.strip())
    if "\0" in "".join(entry.values()):
        raise ValueError("not text")
    return entry


def _command(line: str, name: str, path: str) -> tuple[str, ...]:
    """The words of an Exec line, without the files and addresses that it could be given."""
    meant = {"%": "%", "c": name, "k": path}

    def fill(match: re.Match) -> str:
        return meant.get(match[1], "")

    split = shlex.split(line.replace("\\\\", "\\"))
    command = tuple(
        re.sub(r"%(.)", fill, word) for word in split if not re.fullmatch(r"%[^%ck]", word)
    )
    if not command or not command[0]:
        raise ValueError("no command")
    return command


def _words(text: str) -> list[str]:
    return words(unicodedata.normalize("NFKC", text).replace("_", " "))


def _labels(apps: list[App]) -> list[str]:
    names = [app.name for app in apps]
    return [app.name if names.count(app.name) == 1 else f"{app.name} ({app.id})" for app in apps]


async def launch(command: tuple[str, ...]) -> None:
    """Start it, without a shell. That it has started does not mean that it shows a window."""
    try:
        process = await asyncio.create_subprocess_exec(
            *_LAUNCH,
            *command,
            stdin=asyncio.subprocess.DEVNULL,
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.DEVNULL,
        )
    except OSError:
        raise RuntimeError("not opened: systemd-run is not there to start it") from None
    try:
        await asyncio.wait_for(process.wait(), _LAUNCH_TIME)
    except TimeoutError:
        raise RuntimeError("it is not known whether the application has started") from None
    finally:
        if process.returncode is None:
            with suppress(ProcessLookupError):
                process.kill()
    if process.returncode:
        raise RuntimeError("not opened: the application could not be started")
