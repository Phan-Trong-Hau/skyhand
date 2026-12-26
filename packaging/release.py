"""What the release workflow asks of the repository, for a tag such as v0.1.0.

    python packaging/release.py v0.1.0 dist/packages

Checks that the tag, the versions in the files and the packages agree, writes
SHA256SUMS next to the packages, and prints the notes from CHANGELOG.md. With --rehearse for the
tag it takes the version in the files, and the notes may still be those of "Unreleased".
"""

import hashlib
import json
import re
import sys
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REHEARSE = "--rehearse"


class Mismatch(Exception):
    """The repository is not ready for this tag."""


def versions(root: Path = ROOT) -> dict[str, str]:
    project = tomllib.loads((root / "pyproject.toml").read_text())
    app = json.loads((root / "desktop" / "package.json").read_text())
    return {
        "pyproject.toml": project["project"]["version"],
        "desktop/package.json": app["version"],
    }


def notes(version: str, root: Path = ROOT, rehearsal: bool = False) -> str:
    """The version's part of CHANGELOG.md, without its heading, which must have a date."""
    changelog = (root / "CHANGELOG.md").read_text()
    heading = rf"^## \[{re.escape(version)}\] - \d{{4}}-\d\d-\d\d\n"
    headings = [heading, r"^## \[Unreleased\]\n"] if rehearsal else [heading]
    parts = (
        re.search(rf"{each}(.*?)(?=^## |\Z)", changelog, re.MULTILINE | re.DOTALL)
        for each in headings
    )
    if not (found := next(filter(None, parts), None)) or not found[1].strip():
        raise Mismatch(f"CHANGELOG.md has no dated heading for {version}")
    return found[1].strip() + "\n"


def names(version: str) -> list[str]:
    """As electron-builder names them, and as the README and the site say."""
    return [f"skyhand-{version}.AppImage", f"skyhand_{version}_amd64.deb"]


def write_sums(packages: Path, version: str) -> None:
    lines = []
    for name in names(version):
        if not (packages / name).is_file():
            raise Mismatch(f"{name} was not built")
        with (packages / name).open("rb") as file:
            lines.append(f"{hashlib.file_digest(file, 'sha256').hexdigest()}  {name}\n")
    (packages / "SHA256SUMS").write_text("".join(lines))


def check(tag: str, root: Path = ROOT) -> str:
    """The version that the tag stands for."""
    version = tag.removeprefix("v")
    if tag == version or not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise Mismatch(f"{tag} is not a tag such as v0.1.0")
    for file, found in versions(root).items():
        if found != version:
            raise Mismatch(f"{file} says {found}, the tag {version}")
    return version


def main(tag: str, packages: Path | None) -> int:
    rehearsal = tag == REHEARSE
    try:
        version = check(f"v{versions()['pyproject.toml']}" if rehearsal else tag)
        text = notes(version, rehearsal=rehearsal)
        if packages:
            write_sums(packages, version)
    except Mismatch as problem:
        print(f"release: {problem}", file=sys.stderr)
        return 1
    print(text, end="")
    return 0


if __name__ == "__main__":
    if len(sys.argv) not in (2, 3):
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1], Path(sys.argv[2]) if len(sys.argv) == 3 else None))
