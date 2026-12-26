"""Finding applications. Nothing is ever started here: the launcher's program is a stand-in."""

import os

import pytest

from skyhand import apps
from skyhand.apps import Ambiguous, Apps, NoSuchApp, launch
from skyhand.windows import APP_ID


class Disk:
    def __init__(self, tmp_path):
        self.home, self.system, self.bin = (tmp_path / name for name in ("home", "usr", "bin"))
        self.bin.mkdir()
        self.env = {
            "XDG_DATA_HOME": str(self.home),
            "XDG_DATA_DIRS": f"{self.system}:relative",
            "XDG_CURRENT_DESKTOP": "COSMIC",
            "PATH": str(self.bin),
        }
        # Whatever is not in the home folder belongs to root.
        self.apps = Apps(self.env, lambda path: not path.startswith(str(self.home)))

    def program(self, name):
        path = self.bin / name
        path.write_text("")
        path.chmod(0o755)
        return str(path)

    def add(self, app_id, folder=None, **keys):
        entry = {"Type": "Application", "Name": app_id, "Exec": "run", "Categories": "Utility;"}
        lines = [f"{key}={value}" for key, value in (entry | keys).items() if value is not None]
        self.write(app_id, "\n".join(["[Desktop Entry]", *lines]), folder)

    def write(self, app_id, text, folder=None):
        path = (folder or self.system) / "applications" / f"{app_id}.desktop"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)

    def names(self):
        return [app.name for app in self.apps.installed()]


@pytest.fixture
def disk(tmp_path):
    made = Disk(tmp_path)
    made.run = made.program("run")
    return made


@pytest.mark.parametrize(
    "said", ["COSMIC Text Editor", "cosmic text  editor", "org.x.Edit", "text editor", "Soạn thảo"]
)
def test_finds_an_application_by_its_name(disk, said):
    disk.add("org.x.Edit", **{"Name": "COSMIC Text Editor", "Name[vi]": "Soạn thảo"})
    disk.add("org.x.Files", Name="COSMIC Files")
    assert disk.apps.find(said).id == "org.x.Edit"


@pytest.mark.parametrize(
    "said",
    [
        "",
        "...",
        "it",  # a part so short says little
        "Edi",
        "Text Editor --new-window",
        "Text Editor file.txt",
        "/usr/share/applications/org.x.Edit.desktop",
        "run",
        "Éditeur",
    ],
)
def test_whatever_is_no_name_finds_nothing(disk, said):
    disk.add("org.x.Edit", **{"Name": "Text Editor it", "Name[fr]": "Éditeur"})
    with pytest.raises(NoSuchApp):
        disk.apps.find(said)


def test_a_name_that_fits_several_is_refused_with_all_of_them(disk):
    disk.add("a.Settings", Name="COSMIC Settings")
    disk.add("b.Settings", Name="Qt Settings")
    with pytest.raises(Ambiguous) as refused:
        disk.apps.find("settings")
    assert refused.value.names == ["COSMIC Settings", "Qt Settings"]
    assert disk.apps.find("qt settings").id == "b.Settings"


def test_the_same_name_twice_is_told_apart_by_the_id(disk):
    disk.add("a.Mail", Name="Mail")
    disk.add("b.Mail", Name="Mail")
    with pytest.raises(Ambiguous) as refused:
        disk.apps.find("Mail")
    assert refused.value.names == ["Mail (a.Mail)", "Mail (b.Mail)"]
    assert disk.apps.find("Mail (b.Mail)").id == "b.Mail"


def test_a_whole_name_comes_first_and_what_it_is_last(disk):
    disk.add("a", Name="Files", GenericName="Browser")
    disk.add("b", Name="Files Backup")
    disk.add("c", Name="Firefox", GenericName="Web Browser")
    assert disk.apps.find("files").id == "a"
    assert disk.apps.find("web browser").id == "c"


@pytest.mark.parametrize(
    "keys",
    [
        {"NoDisplay": "true"},
        {"Hidden": "true"},
        {"Terminal": "true"},
        {"Type": "Link"},
        {"OnlyShowIn": "GNOME;"},
        {"NotShowIn": "COSMIC;"},
        {"TryExec": "missing"},
        {"Exec": "missing"},
        {"Exec": None},
        {"Exec": "%U"},
        {"Exec": 'run "open'},
        {"Name": None},
    ],
)
def test_what_a_launcher_would_not_show_is_not_offered(disk, keys):
    disk.add("x", **keys)
    assert disk.names() == []


def test_damaged_files_are_passed_over(disk):
    disk.write("a", "")
    disk.write("b", "[Desktop Entry]\nName=x\0\nType=Application\nExec=run")
    disk.write("c", "x" * (apps._MAX_ENTRY + 1))
    disk.write("d", "[Desktop Action new]\nName=x\nType=Application\nExec=run")
    (disk.system / "applications" / "e.desktop").write_bytes(b"[Desktop Entry]\nName=\xff")
    (disk.system / "applications" / "f.desktop").symlink_to("nowhere")
    (disk.system / "applications" / "g.desktop").mkdir()
    disk.add("fine")
    assert disk.names() == ["fine"]


def test_the_users_own_entry_stands_for_the_systems(disk):
    disk.add("a", Name="Old")
    disk.add("b", Name="Gone")
    disk.add("a", folder=disk.home, Name="New")
    disk.add("b", folder=disk.home, Name="Gone", Hidden="true")
    assert disk.names() == ["New"]


def test_skyhand_does_not_open_itself(disk):
    disk.add(APP_ID, Name="Skyhand")
    assert disk.names() == []


@pytest.mark.parametrize(
    "line,command",
    [
        ("run %U", ()),
        ("run --new-window %u --x", ("--new-window", "--x")),
        ("run --title=%c 100%% %i", ("--title=App", "100%")),
        ("run \"two words\" '$(id)' ; `id`", ("two words", "$(id)", ";", "`id`")),
        ("run @@u %U @@", ("@@u", "@@")),
        (r'run "a\\"b"', ('a"b',)),
    ],
)
def test_the_command_is_the_entrys_without_files(disk, line, command):
    disk.add("x", Name="App", Exec=line)
    assert disk.apps.find("App").command == (disk.run, *command)


def test_the_windows_of_an_application(disk):
    disk.add("org.x.Edit", StartupWMClass="EditWindow")
    assert disk.apps.find("org.x.Edit").windows == {"org.x.edit", "editwindow"}


@pytest.mark.parametrize("kinds", ["Utility;TextEditor;", "Network;WebBrowser", "Office", "Audio"])
def test_a_plain_application_needs_no_question(disk, kinds):
    disk.add("org.x.App", Categories=kinds)
    assert not disk.apps.find("org.x.App").powerful


@pytest.mark.parametrize(
    "keys",
    [
        {"Categories": "System;TerminalEmulator;"},
        {"Categories": "Utility;TerminalEmulator;"},
        {"Categories": "Utility;Development;"},
        {"Categories": "Settings"},
        {"Categories": "System;PackageManager;"},
        {"Categories": "Utility;Security"},
        {"Categories": "Network;RemoteAccess;"},
        {"Categories": "COSMIC"},
        {"Categories": "Made-up;"},
        {"Categories": ""},
        {"Categories": None},
        {"Name": "Best Terminal"},  # though it says that it is only a utility
        {"Name": "Kitty"},
        {"Exec": "xterm"},
        {"Exec": "sh -c run"},
        {"Exec": "env X=1 run"},
        {"Exec": "python3 run"},
        {"Exec": "pkexec run"},
        {"Exec": "setsid run"},
        {"Exec": "nohup run"},
        {"Exec": "timeout 5 run"},
        {"Exec": "run --command=bash org.x.App"},
    ],
)
def test_powerful_and_unknown_applications_need_a_question(disk, keys):
    for name in ("xterm", "sh", "env", "python3", "pkexec", "setsid", "nohup", "timeout"):
        disk.program(name)
    disk.add("org.x.App", **keys)
    assert disk.apps.find("org.x.App").powerful


def test_what_the_model_could_have_written_needs_a_question(disk):
    """It can save a file in an editor. Only root can change the others."""
    disk.add("mine", folder=disk.home)
    assert disk.apps.find("mine").powerful
    disk.home.joinpath("tool").write_text("")
    disk.home.joinpath("tool").chmod(0o755)
    disk.add("other", Exec=f"{disk.home}/tool")
    assert disk.apps.find("other").powerful


def test_protected_files(tmp_path):
    mine = tmp_path / "file"
    mine.write_text("")
    if os.getuid():
        assert not apps._is_protected(str(mine))
    assert not apps._is_protected(str(tmp_path / "missing"))
    assert apps._is_protected("/etc/passwd")


@pytest.fixture
def starter(tmp_path, monkeypatch):
    """A stand-in for systemd-run that notes what it was given."""
    script, said = tmp_path / "starter", tmp_path / "said"

    def make(ending="exit 0"):
        script.write_text(f'#!/bin/sh\nprintf "%s\\n" "$@" > {said}\n{ending}\n')
        script.chmod(0o755)
        return said

    monkeypatch.setattr(apps, "_LAUNCH", (str(script), *apps._LAUNCH[1:]))
    return make


async def test_a_command_is_started_as_it_is(starter):
    said = starter()
    await launch(("/usr/bin/x", "$HOME", "a b; c"))
    options = said.read_text().splitlines()
    assert options[-4:] == ["--", "/usr/bin/x", "$HOME", "a b; c"]
    assert "--expand-environment=no" in options


async def test_a_failure_to_start_is_told(starter, monkeypatch):
    starter("exit 1")
    with pytest.raises(RuntimeError, match="could not be started"):
        await launch(("/usr/bin/x",))
    starter("exec sleep 5")
    monkeypatch.setattr(apps, "_LAUNCH_TIME", 0.05)
    with pytest.raises(RuntimeError, match="not known"):
        await launch(("/usr/bin/x",))
    monkeypatch.setattr(apps, "_LAUNCH", ("/no/such/program",))
    with pytest.raises(RuntimeError, match="not there"):
        await launch(("/usr/bin/x",))
