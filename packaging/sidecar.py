"""What PyInstaller freezes: the same entry point as the `skyhand` command."""

import sys

import skyhand.__main__ as entry  # PyInstaller does not follow "from skyhand import __main__"


class NoDesktop:
    """For checking a package where /dev/uinput is missing: it can do nothing at all."""

    def close(self) -> None:
        pass


if sys.argv[1:] == ["--without-input"]:
    entry.open_desktop = NoDesktop

entry.main()
