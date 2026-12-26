---
title: Commands
description: The app's flags, the make targets and the scripts.
group: reference
order: 6
---

## The app {#app}

The .deb installs `skyhand`. The AppImage takes the same flags.

| Command | What it does |
| --- | --- |
| `skyhand` | Opens the app |
| `skyhand --stop` | Turns control off. Exits with 1 if no Skyhand answered |
| `skyhand --doctor` | Checks the computer. Exits with 1 if a check failed |

## Make targets {#make}

| Target | What it does |
| --- | --- |
| `make setup` | Installs the dependencies, builds the page, prints the commands that need sudo |
| `make doctor` | Checks the computer |
| `make run` | Runs the server; acts on your desktop |
| `make app` | Runs the desktop app from source; acts on your desktop |
| `make dev` | Runs the server and rebuilds the page on change |
| `make web` | Builds the page |
| `make build` | Builds the page, the app and this site |
| `make test` | Runs all tests |
| `make lint` | Checks style and types |
| `make package` | Builds the .deb and the AppImage into `dist/packages`, then checks them |
| `make check-package` | Only checks them. `CHECK_FLAGS=--without-input` where there is no `/dev/uinput` |
| `make open` | Opens the page of the background service |

## Scripts {#scripts}

> `check_pointer.py`, `try_monitors.py`, `check_grounding.py` and `eval.py` act on your real desktop.

| Script | What it does |
| --- | --- |
| `scripts/check_pointer.py` | Moves the pointer to 5 points, without clicking |
| `scripts/try_monitors.py` | Moves the pointer between two monitors, without clicking or taking pictures, and says whether Skyhand can work on them |
| `scripts/check_grounding.py` | Serves a page with 10 buttons on port 8766, to measure click accuracy |
| `scripts/probe_approval.py` | Tests voice approval with real Gemini and a synthetic voice. `--action click`, `--language vi` |
| `scripts/probe_icons.py --yes-use-quota` | Measures with real Gemini how often small icon buttons are hit, on made-up screens. `--sessions N`, and `--variant` to compare |
| `scripts/probe_usage.py --yes-use-quota` | Finds out with real Gemini how the reported tokens add up. Skyhand shows no tokens or cost until that is known |
| `scripts/eval.py --yes-control-my-mouse` | Runs 36 tasks, prints the success rate, and keeps the result and the traces in `eval/runs/`. `--only ID,ID` for some. Quit Skyhand first, and press any key to stop it |
| `scripts/eval_report.py show RUN…` | The success rate of some runs together, with its uncertainty. A run is a folder in `eval/runs/` |
| `scripts/eval_report.py compare --base RUN… --new RUN…` | Says whether the new runs are worse. Exits with 1 if they are, and with 2 if they cannot be compared |

Run them with `uv run python`. The probes and `eval.py` use API quota.
