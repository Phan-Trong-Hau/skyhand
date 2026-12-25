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
| `skyhand --stop` | Turns control off. Exits with 1 if no skyhand answered |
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

> These act on your real desktop, except `probe_approval.py`.

| Script | What it does |
| --- | --- |
| `scripts/check_pointer.py` | Moves the pointer to 5 points, without clicking |
| `scripts/check_grounding.py` | Serves a page with 10 buttons on port 8766, to measure click accuracy |
| `scripts/probe_approval.py` | Tests voice approval with real Gemini and a synthetic voice. `--action click`, `--language vi` |
| `scripts/eval.py --yes-control-my-mouse` | Runs 30 tasks and prints the success rate. `--only ID,ID` for some. Quit skyhand first, and press any key to stop it |

Run them with `uv run python`. The last two use API quota.
