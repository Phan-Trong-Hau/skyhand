---
title: Configuration
description: Environment variables, files on disk and the background service.
group: reference
order: 5
---

## Environment variables {#environment}

| Variable | Effect |
| --- | --- |
| `GEMINI_API_KEY` | The API key. One saved in Settings wins |
| `GEMINI_MODEL` | The Gemini model; `gemini-4-live` by default |
| `XDG_CONFIG_HOME` | Where the settings are; `~/.config` by default |
| `XDG_DATA_HOME` | Where the history is; `~/.local/share` by default |
| `SKYHAND_TRACE` | `0` keeps no [trace](sessions.md#trace) of the sessions |
| `SKYHAND_SERVICE` | `1` writes the link to `$XDG_RUNTIME_DIR/skyhand/url` instead of printing it |

`GEMINI_API_KEY`, `GEMINI_MODEL` and `SKYHAND_TRACE` can also be in a `.env` file in the folder where the server starts: the source folder with `make run`, `~/.config/skyhand` in the app. The environment wins over that file.

The address (`127.0.0.1`), the port (8765) and the action limits are fixed in the code.

## Files {#files}

| File | Content |
| --- | --- |
| `~/.config/skyhand/.env` | The API key saved in Settings |
| `~/.config/skyhand/settings.json` | The permission level: `{"level": "ask", "signature": "…"}` |
| `~/.config/skyhand/settings.key` | The random key that signs it |
| `~/.config/skyhand/idle.json`, `idle.key` | After how many minutes a forgotten session ends, signed in the same way; anything else means 5 |
| `~/.config/skyhand/language` | `en` or `vi`; anything else means `en` |
| `~/.config/skyhand/electron/` | The data of the app's window |
| `~/.local/share/skyhand/history.db` | The history and the traces: SQLite, not encrypted |

With neither `settings.json` nor `settings.key`, the level is When needed. To set it from the source folder, run this and restart Skyhand:

```sh Set the level
uv run python -c "import os; from skyhand.config import save_level, settings_path; save_level(settings_path(os.environ), 'ask')"
```

## Background service {#service}

`make setup` prints the commands that install `deploy/skyhand.service` as a systemd user service. The app and the service cannot run together: both use port 8765.

```sh Open and watch the service
make open
journalctl --user -u skyhand
```

If your browser cannot read the file that `make open` gives it, as a Flatpak or Snap may not, copy the link from `$XDG_RUNTIME_DIR/skyhand/url`.
