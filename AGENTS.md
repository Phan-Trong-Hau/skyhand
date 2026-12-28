# Working on Skyhand

A desktop agent for Linux (Pop!_OS COSMIC, Wayland, one monitor at a time): Gemini Live hears the user, sees the
screen and drives the **real** mouse and keyboard through uinput. Everything the user sees is in
English by default and in Vietnamese if they choose it; code, comments and commits are in English.

## Layout

| Path | What it is |
| --- | --- |
| `src/skyhand/` | the server (Python 3.14, FastAPI): `live.py` the Gemini session, approvals and click checks; `aim.py` the second look at where a click goes; `safety.py` STOP, permission levels, action limit; `input.py` uinput; `apps.py` installed applications; `frames.py` picture comparison; `wayland.py` the Wayland client that captures, `screen.py` its pictures for the bridge; `monitors.py` how the monitors lie, which one is worked on and has the pointer; `windows.py` which window is active, and minimising ours; `stop_button.py` STOP on the screen; `lock.py` whether the screen is locked; `server.py` HTTP and WebSocket; `language.py` the two languages and the words that approve; `history.py`, `config.py` files on disk; `trace.py` the records of a session, `usage.py` its tokens, `stats.py` the numbers made of them |
| `web/` | the page (React 19, TypeScript, Tailwind 4). `src/lib/protocol.ts` mirrors `src/skyhand/protocol.py`; `/?demo=<scene>` in a dev build shows made-up states |
| `desktop/` | the Electron shell: a window, a tray icon and the server as a child process; `text.ts` has its words |
| `site/` | the landing pages, in English at `/` and Vietnamese at `/vi/`: the first page and Install; `src/page.ts` lists them and the redirects (their HTML is made in memory), `src/sections.ts` has the parts of the first, `src/pages/` and `src/css/` what only one of them loads, `src/gl/` the 3D scenes, `src/motion*.ts` what follows the scroll, and a demo made of the app's own window over a made-up session (`web/src/playground/`). The documentation is in `site/docs/`, apart from the rest: a Markdown file for each page and language, see its `README.md`. `release.ts` holds every command shown, and `RELEASE`, which switches the downloads on |
| `docs/design/` | `DESIGN.md`, and `tokens.css`, which `web/` and `site/` import |
| `assets/logo/` | two SVGs and `render.py`, which draws every PNG |
| `scripts/`, `eval/` | checks and the evaluation (`eval.py` runs it, `eval_report.py` reads its runs in `eval/runs/`); some move the real mouse, see below |
| `packaging/` | PyInstaller spec, the check of the finished packages, and `release.py` for the release workflow (how to release: `CONTRIBUTING.md`) |

## Commands

```sh
make setup             # dependencies; prints, never runs, the sudo commands
make lint test build   # must pass before a commit is called done
make package           # .deb and AppImage; deletes dist/packages first, so not while the app runs from there
uv run pytest -q tests/test_live.py           # one Python file
cd web && npm test                            # also in desktop/ and site/
uv run python scripts/eval_report.py compare --base RUN... --new RUN...  # exits with 1 if worse; reads files only
```

## Never

- **Real input or screen capture in a test, or to try something out.** Tests use the fakes in `tests/fakes.py` and
  `tests/fake_compositor.py`, and fake media in `web/`. `scripts/check_pointer.py`, `try_monitors.py`, `check_grounding.py`, `eval.py`, `make run` and `make app`
  act on the user's desktop, and `probe_approval.py`, `probe_usage.py` and `probe_icons.py` use the API quota: run them only when the user asks.
- **Print, log or commit the API key** (`.env`, `~/.config/skyhand/.env`), the access token, or anything from the
  user's history (`~/.local/share/skyhand/history.db`). `make doctor` checks the key without showing it.
- Run `sudo`, or kill a running Skyhand: say what is needed instead.

## Safety rules the code must keep

- STOP always wins: button, `Esc`, "dừng"/"stop", the button on the screen, the tray, `skyhand --stop`, `POST /api/stop`. Nothing turns control
  back on after it but the user; in `full` the server refuses the automatic start if STOP came since Start was pressed. A pause for the level sheet comes back only if nothing else stopped it meanwhile.
- The approval gate is in `live.py` (`_is_risky`), not in the prompt. It names what is asked for: a new tool runs unasked until
  it is added there.
- Levels: `ask` (every click and pressing key too), `needed` (default; Enter, Delete, most shortcuts, multi-line
  text, terminals and other powerful applications), `full` (nothing). Kept in `~/.config/skyhand/settings.json`, signed with `settings.key`; no trace of either means `needed`,
  anything unsigned, damaged or half missing means `ask`. The signature stops the model editing the file, not code that
  runs as the user, such as an approved terminal command.
- Only the user raises the level: control must be off, and 2 s past the last action. The model can click in Skyhand's
  own window, so every new control there needs the same thought. Typed text never approves anything.
- The second look (`aim.py`) moves a click before the user is asked and before every check of its place, never after. It takes a second or more, so what was
  made sure of before it is made sure of again (`_refuse_moved_on`), and the place must look, in every level, as in the picture looked at,
  also when the look failed: the wait was as long. A look that disagrees (not there, too far, too large) refuses the click, twice for one
  target and place; then it goes as the model chose it. A repeat after "the screen changed" is looked at again, may change during that look, and never goes
  back to a point that the look had moved it from. What the model calls its target is not shown to the user: only the picture is.
- What the approval picture shows is exactly what is compared before the click (`CUT_WIDTH`, `CUT_HEIGHT` in
  `frames.py`, `SHARE` in `TargetPicture.tsx`).
- With several monitors, nothing is pressed or typed unless it is certain that the pointer, or the active window, is on the
  monitor that the model sees. An approval holds only for the monitor it was asked about. A change of monitors ends control.
- Keys never go to Skyhand's own window: `Desktop` asks `windows.py` right before each chord, in every level. Our window goes
  away before an action; after that a click needs a frame from since then (`_refuse_click_behind`), and so do keys once our window has lost the focus
  (`_refuse_unseen_keys`). Approved keys go only to the window that was active when they were asked for; if none was, a chord with Super still goes to the desktop unless another window has been active since. Without COSMIC's protocols
  nothing is known, so do not rely on it elsewhere; but only the desktop's complete list may say so. Any other failure refuses keys.
- A window of ours that the user has brought up stays: actions wait (`_wait_for_user`). Whatever raises it for us goes through `Windows.show()`.
- The API key is set in the page's settings, never while there is a session or 2 s after one, and never sent back to the page.
- A session ends by itself (`_until_left_alone` in `live.py`) after some minutes without the user and without an action, and after the
  computer has been asleep, and as soon as COSMIC locks the screen (logind's `Lock` signal, `lock.py`: COSMIC sets no `LockedHint`; only from logind itself, and a watch that is lost counts as a lock). That is a STOP. What counts as the user is what resets the action limit (`_user_spoke`) and an answered request; a refused call
  counts as nothing. The time is in `idle.json`, signed with a key of its own, and changes only when the API key may.
- `open_app` takes only a name. `apps.py` finds the entry once (`_app_for`); that same `App` is judged, shown to the user and started, without a shell.
  It is asked for below `full` unless it is known to be harmless: a plain category, no powerful one, and files that only root can change. Tests never start an application:
  `Desktop` starts nothing unless it is given `launch`.
- The model is told that input was sent, never that it worked. Window titles are chosen by web pages: only as
  `untrusted_title`, and not at all if they pose as a `[skyhand]` note.
- The page hears of an action (`acting`) before its input, and its message box takes nothing until 2 s after it.
- The screen is captured in one of two ways. In the app the server does it (`GET /api/screen` says whether it can), without any
  dialog: only while a session runs, only when the page asks for a picture (so a hung page blinds the model), and the page says
  "Watching the screen". Then the page must never call `getDisplayMedia`, not even when the server fails. In a browser, or without
  `ext-image-copy-capture-v1`, the page captures.
- The model is sent a frame only if it tells it something new (`_is_news` in `live.py`): against the last one *sent*, one pixel of the overview is enough. Whatever the
  user begins to say or writes, any note of ours, an action and the going of our window send the current one, changed or not. A skipped frame is noted in `link.sent` as the sent
  picture once more, so that `seen.after` goes on. `link.seen` is every picture that the model may be acting on, and an action must fit all of them: after speech or a
  text the one it forced and the one before that, as nobody can tell which was used.
  A message that still waits for its picture as the connection ends goes to the next one, unless STOP came after it. The checks before a click or a key read the newest captured frame, never the last sent one.
- No frames leave the page without a session, also while the app keeps the screen shared.
- More than one output: no control. The page checks, and so does the server when it captures.
- The language is in `~/.config/skyhand/language`, set with `POST /api/language` and never during a session. Only its own words approve
  (`language.py`), as a whole utterance with nothing else in it; "stop" and "dừng" stop in both. English words are common in talk, so: no code that
  sounds like one ("four" is transcribed as "for"), no "?" or "%", and the model may say no form of "allow" or "approve", nor read them in what we tell it.
- A trace (`trace.py`; the kinds are in `docs/superpowers/specs/2026-12-25-platform-design.md`) holds no sound, picture, key, access token or resumption handle, only
  sizes and durations; a new kind of record or field is held to the same, with a test in `tests/test_live_trace.py`. Nothing sends it anywhere. Tracing never delays, breaks or
  decides anything: the bridge calls `Tracer`, which swallows its own failures, and lets nothing depend on it.
- Only the evaluation may say "success rate", never the app or the numbers from traces: these know that input was sent, not that it worked.
- The error strings of an action's result (`control is off`, `user did not approve`, ...) are looked up by the page: do not translate or reword them.
- The name is "Skyhand" wherever people read it, and in what the model is told; `skyhand` only in identifiers: commands, packages, files,
  paths, the app id, `productName`, the `[skyhand]` mark of a note.
- A new text for the user needs both languages. `README.md` and `README.vi.md` say the same.
- Claims in both READMEs, `site/src/copy.ts` and `site/docs/` must match the code; `site/test/` and `site/docs/test/` check some of them. A new endpoint, message, tool, make target or variable goes into the reference pages in both languages.

## Style

- Test first. A bug fix starts with a test that fails for the real cause.
- Small functions, few comments, and those say why. `ruff` formats Python (100 columns).
- Colours come from `docs/design/tokens.css` only; read `DESIGN.md` before changing the interface.
- Conventional commits with a scope: `fix(safety): ask before Alt on its own in safe mode`. One subject per commit.
  Do not push unless asked.
