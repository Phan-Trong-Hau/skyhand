"""packaging/notices.py: every licence we ship is known, allowed and has its text."""

import importlib.util
import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("notices", ROOT / "packaging" / "notices.py")
notices = importlib.util.module_from_spec(spec)
spec.loader.exec_module(notices)


@pytest.mark.parametrize(
    "license", ["MIT", "Apache 2.0", "MIT OR Apache-2.0", "GPL-3.0 OR MIT", "(MIT AND ISC)"]
)
def test_permissive_licences_are_allowed(license):
    assert notices.judge("it", license)


@pytest.mark.parametrize(
    "license", ["GPL-3.0-only", "MIT AND GPL-2.0", "unknown", "", "Standard 'no charge' license"]
)
def test_others_stop_the_build(license):
    with pytest.raises(notices.Unfit, match="it: the licence"):
        notices.judge("it", license)


def test_the_parts_of_the_server_are_found_by_their_modules():
    modules = ["google.genai.live", "PIL.Image", "_cffi_backend.cpython-314-x86_64-linux-gnu.so"]
    parts = notices.python_parts([*modules, "json", "skyhand.live"])
    names = [part.name.split()[0] for part in parts]
    assert {"cffi", "google-genai", "pillow"} <= set(names) and "skyhand" not in names
    assert all(part.text for part in parts)


def test_every_text_kept_here_is_used_and_there():
    assert {part[3] for part in notices.STATIC} == {file.stem for file in notices.TEXTS.iterdir()}
    assert all(part.text for part in notices.static_parts())


def lock(folder, **packages):
    entries = {"": {"name": "page"}}
    for name, package in packages.items():
        path = folder / "node_modules" / name
        path.mkdir(parents=True)
        (path / "LICENSE").write_text(f"text of {name}")
        entries[f"node_modules/{name}"] = {"version": "1.0.0", **package}
    (folder / "package-lock.json").write_text(json.dumps({"packages": entries}))


def test_the_page_names_what_it_is_made_of_and_not_its_tools(tmp_path):
    lock(
        tmp_path,
        react={"license": "MIT"},
        vite={"license": "MIT", "dev": True},
        css={"license": "MIT", "dev": True},
    )
    names = [part.name for part in notices.npm_parts(tmp_path, also=("css",))]
    assert names == ["css 1.0.0", "react 1.0.0"]


def test_a_part_without_a_text_or_with_another_licence_stops_the_build(tmp_path):
    lock(tmp_path, odd={"license": "SSPL-1.0"})
    with pytest.raises(notices.Unfit, match="SSPL"):
        notices.npm_parts(tmp_path)
    assert notices.npm_parts(tmp_path, skip=("odd",)) == []
    lock(tmp_path / "b", bare={"license": "MIT"})
    (tmp_path / "b/node_modules/bare/LICENSE").unlink()
    with pytest.raises(notices.Unfit, match="no licence text"):
        notices.npm_parts(tmp_path / "b")


def test_the_same_text_is_printed_once():
    parts = [notices.Part(name, "MIT", "https://a", "the text") for name in ("a", "b")]
    text = notices.render("Hello", parts)
    assert text.count("the text") == 1 and "\na\n" in text and "\nb\n" in text


@pytest.mark.parametrize("project", ["web", "site", "desktop"])
def test_every_licence_in_the_lock_files_of_what_we_ship_is_allowed(project):
    """Also where node_modules is not installed. GSAP is on the website only, under its own terms."""
    packages = json.loads((ROOT / project / "package-lock.json").read_text())["packages"]
    for path, package in packages.items():
        if path and not package.get("dev"):
            name = path.rpartition("node_modules/")[2]
            if (project, name) != ("site", "gsap"):
                notices.judge(name, package["license"])
