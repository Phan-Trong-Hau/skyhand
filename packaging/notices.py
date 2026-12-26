"""The licences of what Skyhand is shipped with, as one text.

    python packaging/notices.py site > THIRD_PARTY_NOTICES.txt

`make package` writes the text for the app: packaging/skyhand.spec passes the Python modules that
it really bundled. A licence that is not in ALLOWED stops the build, and so does a part without a
licence text. What this file knows by hand is in STATIC; its texts are in packaging/licenses/.
"""

import json
import re
import sys
from collections.abc import Iterable
from dataclasses import dataclass
from importlib import metadata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TEXTS = ROOT / "packaging" / "licenses"
ALLOWED = {
    "0BSD",
    "Apache-2.0",
    "BSD-2-Clause",
    "BSD-3-Clause",
    "ISC",
    "MIT",
    "MIT-0",
    "MIT-CMU",
    "MPL-2.0",  # certifi, unmodified: only its own files are under it
    "OFL-1.1",
    "PSF-2.0",
}
# What packages write instead of the SPDX name.
_ALIASES = {
    "Apache 2.0": "Apache-2.0",
    "Apache License, Version 2.0": "Apache-2.0",
    "BSD": "BSD-2-Clause",  # pyasn1-modules, whose text has two clauses
}
_FILE = re.compile(r"licen[cs]e|copying|notice", re.IGNORECASE)
_RULE = "=" * 78
# Types only: nothing of them is in a build.
_TYPES = re.compile(r"@types/|csstype$")


class Unfit(Exception):
    """Something may not be shipped, or its licence is not known."""


@dataclass(frozen=True)
class Part:
    name: str
    license: str
    url: str
    text: str


# The parts of Python itself come from python-build-standalone, which uv installs. The runtime is
# the first bytes of the AppImage.
_PYTHON = "https://github.com/astral-sh/python-build-standalone"
STATIC = [
    ("CPython", "PSF-2.0", "https://www.python.org/", "cpython"),
    ("OpenSSL, in Python and in cryptography", "Apache-2.0", "https://openssl.org/", "openssl-3"),
    ("SQLite, in Python", "public domain", "https://sqlite.org/copyright.html", "sqlite"),
    ("Expat, in Python", "MIT", "https://libexpat.github.io/", "expat"),
    ("libffi, in Python and in cffi", "MIT", "https://sourceware.org/libffi/", "libffi"),
    ("mpdecimal, in Python", "BSD-2-Clause", _PYTHON, "mpdecimal"),
    ("bzip2, in Python", "bzip2-1.0.6", "https://sourceware.org/bzip2/", "bzip2"),
    ("liblzma, in Python", "0BSD", "https://tukaani.org/xz/", "liblzma"),
    ("libedit, in Python", "BSD-3-Clause", "https://thrysoee.dk/editline/", "libedit"),
    ("ncurses, in Python", "X11", "https://invisible-island.net/ncurses/", "ncurses"),
    ("libuuid, in Python", "BSD-3-Clause", _PYTHON, "libuuid"),
    ("zlib, in Python and in the AppImage's runtime", "Zlib", "https://zlib.net/", "zlib"),
    (
        "Zstandard, in Python and in the AppImage's runtime",
        "BSD-3-Clause",
        "https://github.com/facebook/zstd",
        "zstd",
    ),
    (
        "AppImage type 2 runtime (only in the AppImage)",
        "MIT",
        "https://github.com/AppImage/type2-runtime",
        "appimage-runtime",
    ),
    (
        "libfuse 3, in the AppImage's runtime, whose address has the source and how to build it",
        "LGPL-2.1",
        "https://github.com/libfuse/libfuse",
        "libfuse",
    ),
    (
        "squashfuse, in the AppImage's runtime",
        "BSD-2-Clause",
        "https://github.com/vasi/squashfuse",
        "squashfuse",
    ),
    (
        "mimalloc, in the AppImage's runtime",
        "MIT",
        "https://github.com/microsoft/mimalloc",
        "mimalloc",
    ),
    ("musl, in the AppImage's runtime", "MIT", "https://musl.libc.org/", "musl"),
]
GSAP = """GSAP is NOT under an open source licence, and not under Skyhand's: Copyright 2008-2026,
GreenSock. All rights reserved. Subject to the terms at https://gsap.com/standard-license, which
allow its use on any website free of charge, and forbid it in tools that let people build
animations without code and compete with Webflow. It is on Skyhand's website only, never in the app."""
SOUNDS = """The sounds of the website are cut from recordings under CC0 1.0
(https://creativecommons.org/publicdomain/zero/1.0/), by Techrul
(https://freesound.org/people/Techrul/sounds/815614/) and olehenriksen
(https://freesound.org/people/olehenriksen/sounds/771250/)."""


def judge(name: str, license: str) -> str:
    """The licence under its SPDX name; raises Unfit if it may not be shipped."""
    license = _ALIASES.get(license, license)
    if not any(
        all(each in ALLOWED for each in choice.split(" AND "))
        for choice in license.strip("()").split(" OR ")
    ):
        raise Unfit(f"{name}: the licence {license[:60]!r} is not allowed (packaging/notices.py)")
    return license


def _text(name: str, files: Iterable[Path]) -> str:
    texts = [file.read_text(encoding="utf-8").strip() for file in sorted(files)]
    if not any(texts):
        raise Unfit(f"{name}: no licence text")
    return "\n\n".join(dict.fromkeys(texts))


def python_parts(modules: Iterable[str]) -> list[Part]:
    """The distributions that the modules come from, Skyhand and Python itself left out."""
    owners = metadata.packages_distributions()
    # Also as files, such as _cffi_backend.cpython-314-x86_64-linux-gnu.so or evdev/_input....so.
    tops = {re.split(r"[./]", module)[0] for module in modules}
    names = {owner for top in tops for owner in owners.get(top, [])}
    parts = []
    for name in sorted(names - {"skyhand"}, key=str.lower):
        dist = metadata.distribution(name)
        files = [
            Path(str(dist.locate_file(file)))
            for file in dist.files or []
            if ".dist-info" in file.parts[0] and _FILE.search(file.name)
        ]
        about = dist.metadata
        license = judge(name, about.get("License-Expression") or about.get("License") or "unknown")
        url = f"https://pypi.org/project/{dist.name}/{dist.version}/"
        parts.append(Part(f"{dist.name} {dist.version}", license, url, _text(name, files)))
    return parts


def npm_parts(project: Path, also: Iterable[str] = (), skip: Iterable[str] = ()) -> list[Part]:
    """What the lock file calls a dependency of the page, and `also` some that build it."""
    lock = json.loads((project / "package-lock.json").read_text())["packages"]
    parts = []
    for path, package in sorted(lock.items()):
        name = path.rpartition("node_modules/")[2]
        if not name or _TYPES.match(name) or name in skip:
            continue
        if (package.get("dev") or package.get("optional")) and name not in also:
            continue
        license = judge(name, package.get("license", "unknown"))
        folder = project / path
        text = _text(name, (file for file in folder.iterdir() if _FILE.search(file.name)))
        version = package["version"]
        url = f"https://www.npmjs.com/package/{name}/v/{version}"
        parts.append(Part(f"{name} {version}", license, url, text))
    return parts


def static_parts() -> list[Part]:
    return [
        Part(name, license, url, _text(name, [TEXTS / f"{file}.txt"]))
        for name, license, url, file in STATIC
    ]


def render(introduction: str, parts: list[Part]) -> str:
    """The same text only once, for all the parts that have it."""
    groups: dict[str, list[Part]] = {}
    for part in dict.fromkeys(parts):
        groups.setdefault(part.text, []).append(part)
    blocks = [introduction.strip()]
    for text, group in groups.items():
        heads = "\n".join(f"{part.name}\n    {part.license}, {part.url}" for part in group)
        blocks.append(f"{_RULE}\n{heads}\n{'-' * 78}\n\n{text}")
    return "\n\n".join(blocks) + "\n"


_STYLES = ("tailwindcss",)  # its base styles are in every build
_FONT = "@fontsource-variable/inter"


def for_app(modules: Iterable[str]) -> str:
    introduction = """Skyhand is under the MIT licence, see LICENSE.txt. It is shipped with the software below, each part
under its own licence. Electron and Chromium have theirs in LICENSE.electron.txt and
LICENSES.chromium.html, in the same folder. The program that starts the server is PyInstaller's
bootloader, whose licence (GPL-2.0 with an exception) allows programs under any licence to be
shipped with it: https://pyinstaller.org/en/stable/license.html"""
    page = npm_parts(ROOT / "web", also=_STYLES)
    return render(introduction, static_parts() + python_parts(modules) + page)


def for_site() -> str:
    introduction = f"""The website of Skyhand is under the MIT licence of Skyhand, but for the parts below.

{GSAP}

{SOUNDS}"""
    own = npm_parts(ROOT / "site", also=(*_STYLES, "lucide", _FONT), skip=("gsap",))
    return render(introduction, own + npm_parts(ROOT / "web", also=_STYLES))


if __name__ == "__main__":
    if sys.argv[1:] != ["site"]:
        sys.exit(__doc__)
    try:
        print(for_site(), end="")
    except Unfit as problem:
        sys.exit(f"notices: {problem}")
