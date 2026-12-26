---
title: Project layout
description: Which folder and file does what.
group: reference
order: 7
---

| Folder | What it is |
| --- | --- |
| `src/skyhand/` | The server, in Python |
| `web/` | The page: React, TypeScript, Tailwind |
| `desktop/` | The Electron app |
| `site/` | This site; the docs are in `site/docs/` |
| `docs/design/` | `DESIGN.md`, and `tokens.css` with every colour |
| `packaging/` | The PyInstaller spec, the check of the packages, the release script |
| `scripts/`, `eval/` | Setup, checks, and the evaluation: its tasks, its runs and the report |
| `tests/` | The Python tests; the others are in `web/src/`, `desktop/test/` and `site/` |

## The server's files {#server-files}

| File | What it does |
| --- | --- |
| `live.py` | The Gemini session, approvals and click checks |
| `tools.py` | The tools, their arguments, and the gate that every call goes through |
| `safety.py` | STOP, levels, blocked keys, action limit |
| `input.py` | The virtual mouse and keyboard |
| `apps.py` | Finds and starts installed applications |
| `server.py`, `protocol.py` | HTTP and WebSocket |
| `frames.py` | Compares pictures |
| `wayland.py`, `screen.py` | Screen capture |
| `monitors.py` | How the monitors lie, and which one has the pointer |
| `windows.py` | Which window is active; minimises Skyhand's own |
| `stop_button.py` | STOP on the screen |
| `lock.py` | Notices that the screen is locked |
| `language.py` | The two languages and the words that approve |
| `history.py`, `config.py` | Files on disk |
| `trace.py`, `usage.py`, `stats.py` | What happens in a session, as records; the tokens it used; the numbers made of them |
| `logging.py` | One log line per event, without content |
