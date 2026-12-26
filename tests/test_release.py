"""packaging/release.py, and that the workflow and the repository fit it."""

import importlib.util
import json
import re
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("release", ROOT / "packaging" / "release.py")
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)

CHANGELOG = "# Changelog\n\n## [Unreleased]\n\n- later\n\n## [1.2.3] - 2027-01-02\n\n- new\n\n## [1.2.2] - 2027-01-01\n\n- old\n"


@pytest.fixture
def repo(tmp_path):
    (tmp_path / "desktop").mkdir()
    (tmp_path / "pyproject.toml").write_text('[project]\nversion = "1.2.3"\n')
    (tmp_path / "desktop" / "package.json").write_text(json.dumps({"version": "1.2.3"}))
    (tmp_path / "CHANGELOG.md").write_text(CHANGELOG)
    return tmp_path


def test_the_tag_and_the_versions_agree(repo):
    assert release.check("v1.2.3", repo) == "1.2.3"
    for tag in ("1.2.3", "v1.2", "v1.2.3-rc1", "v1.2.3\n"):
        with pytest.raises(release.Mismatch, match="is not a tag"):
            release.check(tag, repo)
    (repo / "desktop" / "package.json").write_text(json.dumps({"version": "1.2.2"}))
    with pytest.raises(release.Mismatch, match="desktop/package.json says 1.2.2"):
        release.check("v1.2.3", repo)


def test_the_notes_are_the_versions_own_part(repo):
    assert release.notes("1.2.3", repo) == "- new\n"
    assert release.notes("1.2.2", repo) == "- old\n"
    for missing in ("1.2.4", "Unreleased"):
        with pytest.raises(release.Mismatch, match="CHANGELOG"):
            release.notes(missing, repo)


def test_a_rehearsal_needs_no_date_but_still_notes(repo):
    assert release.notes("1.2.4", repo, rehearsal=True) == "- later\n"
    assert release.notes("1.2.3", repo, rehearsal=True) == "- new\n"
    (repo / "CHANGELOG.md").write_text(
        "# Changelog\n\n## [Unreleased]\n\n## [1.2.2] - 2027-01-01\n"
    )
    with pytest.raises(release.Mismatch, match="CHANGELOG"):
        release.notes("1.2.4", repo, rehearsal=True)


def test_the_repository_passes_a_rehearsal(capsys):
    assert release.main(release.REHEARSE, None) == 0
    assert "### Added" in capsys.readouterr().out


def test_sha256sum_accepts_the_sums(tmp_path):
    with pytest.raises(release.Mismatch, match="was not built"):
        release.write_sums(tmp_path, "1.2.3")
    for name in release.names("1.2.3"):
        (tmp_path / name).write_text(name)
    release.write_sums(tmp_path, "1.2.3")
    # As the README says: with only one of the two files downloaded.
    (tmp_path / "skyhand-1.2.3.AppImage").unlink()
    check = ["sha256sum", "--check", "--ignore-missing", "SHA256SUMS"]
    done = subprocess.run(check, cwd=tmp_path, capture_output=True, text=True, check=True)
    assert done.stdout == "skyhand_1.2.3_amd64.deb: OK\n"
    (tmp_path / "skyhand_1.2.3_amd64.deb").write_text("changed")
    assert subprocess.run(check, cwd=tmp_path, capture_output=True, check=False).returncode == 1


def test_the_repositorys_versions_agree():
    assert len(set(release.versions().values())) == 1
    lock = (ROOT / "uv.lock").read_text()
    version = release.versions()["pyproject.toml"]
    assert f'name = "skyhand"\nversion = "{version}"' in lock
    # The file names in the READMEs.
    for readme in ("README.md", "README.vi.md"):
        text = (ROOT / readme).read_text()
        for name in release.names(version):
            assert name in text
        assert set(re.findall(r"skyhand[-_](\d+\.\d+\.\d+)[._]", text)) == {version}


def test_workflow_actions_are_pinned_as_in_ci():
    uses = {
        name: re.findall(r"uses: (\S+)", (ROOT / ".github/workflows" / name).read_text())
        for name in ("ci.yml", "release.yml")
    }
    assert uses["release.yml"]
    for action in uses["ci.yml"] + uses["release.yml"]:
        assert re.fullmatch(r"[\w./-]+@[0-9a-f]{40}", action)
    ours = dict(action.split("@") for action in uses["ci.yml"])
    for name, commit in (action.split("@") for action in uses["release.yml"]):
        assert ours.get(name, commit) == commit


def test_the_release_stays_a_draft():
    text = (ROOT / ".github/workflows/release.yml").read_text()
    assert text.count("gh release") == 1 and "--draft" in text
    assert text.count(": write") == 1
    draft = text[text.index("\n  draft:") :]
    assert ": write" in draft and "gh release" in draft
    assert "if: github.event_name == 'push'" in draft  # never in a rehearsal
    assert "needs: [build, try]" in draft
    # The only push that starts it is that of a tag.
    assert re.search(r"  push:\n    tags: .*\n  \w", text)
