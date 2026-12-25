# Contributing

Bug reports and pull requests are welcome in the [GitHub repository](https://github.com/Phan-Trong-Hau/skyhand). A report is
most useful with the output of `skyhand --doctor` (or `make doctor` from source), your desktop, and what you did. Neither
prints your API key. Do not post the link that skyhand prints, your `.env` file or your session history. For a security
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
on purpose: `make run`, `make app`, `scripts/check_pointer.py`, `scripts/check_grounding.py` and `scripts/eval.py`.

[AGENTS.md](AGENTS.md) describes the layout of the code, the style, and the safety rules that every change must keep. In short:

- write the test first; a bug fix starts with a test that fails for the real cause;
- text that the user sees is written in English and in Vietnamese, and both READMEs say the same;
- colours come from `docs/design/tokens.css`; read [DESIGN.md](docs/design/DESIGN.md) before changing the interface;
- commits follow [Conventional Commits](https://www.conventionalcommits.org/) with a scope, such as `fix(safety): ask before Alt on its own`.

## Build the packages

```sh
make package                                 # the .deb and the AppImage, in dist/packages
make package CHECK_FLAGS=--without-input     # where /dev/uinput is missing or not writable
```

The last step runs the packaged server for a moment on port 8765, so quit skyhand first.

## Release

For the maintainer. A tag starts [release.yml](.github/workflows/release.yml), which tests, builds and leaves a **draft** release that
only people with write access to the repository can see.

1. Set the version in `pyproject.toml`, `desktop/package.json` (`npm version --no-git-tag-version` in `desktop/` also changes its lock file)
   and the file names in both READMEs, then run `uv lock`.
2. In `CHANGELOG.md`, rename `Unreleased` to the version with a date, such as `## [0.1.0] - 2027-01-31`. This part becomes the release notes.
3. Check it: `python3 packaging/release.py v0.1.0` prints the notes, or says what does not agree.
4. Merge to `main`, then tag that commit: `git tag v0.1.0 && git push origin v0.1.0`.
5. Try both packages from the draft on a real COSMIC desktop, then publish the draft on GitHub.
6. Only now set `RELEASE` in `site/src/release.ts` to the version, and take the "No release yet" notes out of both READMEs and the changelog. The site's
   install section and docs then offer the downloads. A test fails if the site and the READMEs disagree.
