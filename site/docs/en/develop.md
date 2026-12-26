---
title: Contributing and testing
description: Set up the project, run the checks and send a change.
group: reference
order: 8
was: develop
---

Set up as under [From source](install.md#source). These checks must pass before a pull request, and CI runs them too:

```sh Checks
{{check}}
```

The tests need no API key and never touch the real mouse, keyboard or screen.

```sh One part
uv run pytest -q tests/test_live.py
cd web && npm test
```

## Rules {#rules}

- Write the test first. A bug fix starts with a test that fails for the real cause.
- A test must not use real input or capture. Use the fakes in `tests/fakes.py` and `tests/fake_compositor.py`.
- Text that the user sees is in English and Vietnamese.
- Colours come from `docs/design/tokens.css`.
- Commits follow Conventional Commits, such as `fix(safety): ask before Alt on its own`.
- Keep the safety rules in [AGENTS.md](../../../AGENTS.md).

## Try it on a real desktop {#by-hand}

> Skyhand then acts on your desktop.

1. Run `scripts/check_pointer.py` and see that the pointer reaches the corners and the middle. With two monitors, run `scripts/try_monitors.py` too: it must end with `VERDICT: PASS`.
2. Run `scripts/check_grounding.py`, open `http://127.0.0.1:8766/` in full screen, and tell Skyhand to click the buttons from 1 to 10 in order. At least 8 must be right.
3. Open an empty text editor, say “Press the Enter key”, then “allow” and the number. The cursor must go to a new line.

## Check the dependencies {#audit}

```sh Audit
for dir in web desktop site; do (cd $dir && npm audit --audit-level=high); done
uv export --no-hashes --no-emit-project --all-groups -q > requirements.audit.txt
uvx pip-audit -r requirements.audit.txt; rm requirements.audit.txt
```

## More {#more}

[CONTRIBUTING.md](../../../CONTRIBUTING.md) has the release steps, [SECURITY.md](../../../SECURITY.md) how to report a security problem, and [CHANGELOG.md](../../../CHANGELOG.md) what has changed.
