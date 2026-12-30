# Contributing

Bug reports and pull requests are welcome in the [GitHub repository](https://github.com/Phan-Trong-Hau/skyhand). A report is
most useful with the output of `skyhand --doctor` (or `make doctor` from source), your desktop, and what you did. Neither
prints your API key. Do not post the link that Skyhand prints, your `.env` file or your session history. For a security
problem, see [SECURITY.md](SECURITY.md).

## Set up

You need git, make, [uv](https://docs.astral.sh/uv/) (it fetches Python 3.14 by itself) and Node.js 22.22.2+, 24.15+ or 26+ with npm.

```sh
git clone https://github.com/Phan-Trong-Hau/skyhand.git
cd skyhand
make setup             # dependencies; prints, never runs, the sudo commands
make lint test build   # must pass before a pull request; CI runs the same checks
```

The tests need no microphone, no API key and no access to the mouse or keyboard. These do act on your real desktop, so run them only
on purpose: `make run`, `make app`, `scripts/check_pointer.py`, `scripts/try_monitors.py`, `scripts/check_grounding.py` and `scripts/eval.py`.
`scripts/probe_approval.py`, `scripts/probe_usage.py` and `scripts/probe_icons.py` leave the desktop alone but use API quota.

[AGENTS.md](AGENTS.md) describes the layout of the code, the style, and the safety rules that every change must keep. In short:

- write the test first; a bug fix starts with a test that fails for the real cause;
- text that the user sees is written in English and in Vietnamese, and both READMEs say the same;
- colours come from `docs/design/tokens.css`; read [DESIGN.md](docs/design/DESIGN.md) before changing the interface;
- commits follow [Conventional Commits](https://www.conventionalcommits.org/) with a scope, such as `fix(safety): ask before Alt on its own`.

## Measure a change

Whether Skyhand does what it is told can only be measured with the real model. Do so for a change to the instructions, the tools or the
checks before a click. Quit Skyhand, and leave the desktop alone for up to 20 minutes a run; any key stops it.

```sh
uv run python scripts/eval.py --yes-control-my-mouse       # three times before the change, three times after it
uv run python scripts/eval_report.py show eval/runs/A
uv run python scripts/eval_report.py compare --base eval/runs/A eval/runs/B eval/runs/C --new eval/runs/D eval/runs/E eval/runs/F
```

To run the same tasks while you go on working, `uv run python scripts/eval_headless.py --yes-use-quota` opens the test page in a
hidden Chromium-based browser (Brave, Chromium or Chrome) and sends the input to that page only. It cannot show whether input and screen
capture work on the desktop, and its runs, kept in `eval/runs/headless/`, are not to be compared with those of `eval.py`.

Each run is a folder in `eval/runs/`, which git ignores: `result.json`, and `trace.db` with what the model was told and did. One run finds only
disasters, and the report says what it cannot tell from chance. A run that was stopped cannot be compared, nor can runs of different tasks.

## Build the packages

```sh
make package                                 # the .deb and the AppImage, in dist/packages
make package CHECK_FLAGS=--without-input     # where /dev/uinput is missing or not writable
```

The last step runs the packaged server for a moment on port 8765, so quit Skyhand first. It also fails on private data, such as a folder
of your computer, and on parts whose licence does not allow them in the package.

```sh
packaging/try-packages.sh dist/packages      # install, upgrade, run and remove them on a clean Ubuntu 24.04; needs docker
```

What Skyhand ships from others is in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). A dependency under a licence that is not in
`ALLOWED` in `packaging/notices.py` stops the build: read the licence before you add it there.

## Release

For the maintainer. A tag starts [release.yml](.github/workflows/release.yml), which tests, builds, tries the packages on a clean Ubuntu and
leaves a **draft** release that only people with write access to the repository can see. A pull request that touches the packaging runs the
same without the draft. So does **Run workflow** on the Actions page, once the file is on `main`: rehearse there before you tag.

1. Set the version in `pyproject.toml`, `desktop/package.json` (`npm version --no-git-tag-version` in `desktop/` also changes its lock file)
   and the file names in both READMEs, then run `uv lock`.
2. In `CHANGELOG.md`, rename `Unreleased` to the version with a date, such as `## [0.1.0] - 2027-01-31`. This part becomes the release notes.
3. Check it: `python3 packaging/release.py v0.1.0` prints the notes, or says what does not agree.
4. Merge to `main`, then tag that commit: `git tag v0.1.0 && git push origin v0.1.0`.
5. Try both packages from the draft on a real COSMIC desktop, then publish the draft on GitHub. Tick
   **Set as a pre-release** for an alpha.
6. Only now set `RELEASE` in `site/src/release.ts` to the version, and take the "No release yet" notes out of both READMEs and the changelog. The site's
   install section and docs then offer the downloads. A test fails if the site and the READMEs disagree.
