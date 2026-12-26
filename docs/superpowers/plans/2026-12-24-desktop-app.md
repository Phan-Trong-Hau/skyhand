# skyhand desktop app Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** An installable desktop app with history, typed chat and working, faster actions.

**Architecture:** Electron shell (`desktop/`) spawns the Python server (packaged with
PyInstaller) and shows its page. History lives in the server; the page reads it over REST.

**Tech Stack:** Python 3.12+, FastAPI, sqlite3, React 19, Vitest, Electron 45,
electron-builder 26, PyInstaller.

**Spec:** docs/superpowers/specs/2026-12-24-desktop-app-design.md

## Global Constraints
- TDD: failing test first. `make lint test build` green before every commit.
- Never send real input in tests (use `tests/fakes.py`). Never print or commit the API key.
- Do not weaken the safety gate, the Origin/Host/token checks or the CSP.
- No new Python runtime dependency; pin npm versions exactly.
- UI text in Vietnamese. Conventional Commits. One task per subagent, one writer at a time.
- Do not edit another task's tests to make yours pass.

## Review Focus
1. The model types into the app's own chat box and sends it.
2. An approval phrase arrives after STOP, or after the timeout.
3. Server dies or the port is taken while the app is open: a clear message, no orphan.
4. History file is corrupt, locked or the disk is full.
5. App quit from the tray while control is armed: disarmed, sidecar gone, keys released.

---

### Task 1: Spoken approval against the real API
**Files:** Create `scripts/probe_approval.py`; Modify `src/skyhand/live.py`; Test `tests/test_live.py`.
- [ ] Probe: real `LiveBridge` and Gemini, fake desktop, blank frame, a synthetic voice made
  by the Live API itself; log message kinds and timings around a pending `press_keys enter`
  (`tool_call_cancellation`, `interrupted`, new `tool_call`). No real input.
- [ ] Write the findings in the report before changing code.
- [ ] Failing test reproducing the observed sequence:
  `test_voice_approval_survives_models_cancellation` (Enter dispatched once after the right
  phrase). Also: wrong phrase, "không", STOP and timeout after the cancellation dispatch nothing;
  a re-issued identical call does not run twice.
- [ ] Fix. If the model has withdrawn the call, do not send its tool response; tell it in a
  text message what was done.
- [ ] Probe passes 3 of 3. Commit `fix(confirm): keep spoken approval working`.

### Task 2: Faster actions
**Files:** `src/skyhand/tools.py`, `src/skyhand/live.py`, their tests.
- Produces: `tools.SETTLE: dict[str, float]` = move 0.2, scroll 0.35, type_text 0.35,
  click 0.6, drag 0.6, press_keys 0.6.
- [ ] Test each tool sleeps its value; STOP during the settle still returns `stopped`.
- [ ] Test `test_first_frame_after_an_action_is_sent_at_once`, and that the tool response is
  sent only after a frame newer than the action, or after 0.5 s.
- [ ] `build_config`: automatic activity detection with `silence_duration_ms=500`; assert it,
  verify the real API accepts it.
- [ ] Put before/after speech-end-to-action-done times in the report.
  Commit `perf: shorten the wait around each action`.

### Task 3: History store and API
**Files:** Create `src/skyhand/history.py`, `tests/test_history.py`; Modify `server.py`,
`__main__.py`, `config.py`, `tests/test_server.py`.
- Produces: `History(path: Path)` with `start() -> int`, `add(session_id: int, kind: str,
  data: dict)`, `finish(session_id)`, `sessions(limit=100) -> list[dict]`
  (`id, started_at, ended_at, title, count`), `entries(session_id) -> list[dict]`
  (`at, kind, data`), `delete(session_id)`, `clear()`, `close()`. `kind` is `user`, `model`,
  `action`, `confirm`. Title is the first user line, at most 60 characters.
- Produces: `GET /api/sessions`, `GET /api/sessions/{id}`, `DELETE /api/sessions/{id}`,
  `DELETE /api/sessions`; all need header `X-Skyhand-Token`; a foreign Origin gets 403.
- [ ] Tests: transcript deltas of one turn become one entry; empty sessions are not listed;
  modes 0600/0700; no token or key in the database; wrong token 401; unknown id 404;
  a corrupt or unwritable database leaves the session working and emits a warning event.
- [ ] Writes must not block the event loop. Commit `feat(history): store sessions locally`.

### Task 4: Typed messages (server)
**Files:** `protocol.py`, `server.py`, `live.py`, `web/src/lib/protocol.ts`, tests.
- Consumes: Task 3 recording of `user` entries.
- Produces: client message `{type:"text", text:string}` (1..2000 characters); server event
  `{type:"text_refused", reason:"busy"|"echo"}`; `LiveBridge.text(value: str)`.
- [ ] Tests: accepted text reaches `send_realtime_input(text=…)`, is echoed as a user
  transcript, resets the budget; "dừng" disarms; refused during an action and 2 s after;
  refused when it contains or is contained in recent `type_text` text (casefold, 8+ chars);
  never approves a pending call; extra fields and wrong types ignored.
- [ ] Commit `feat(chat): accept typed messages`.

### Task 5: Chat composer and microphone-off sessions (web)
**Files:** Create `web/src/components/Composer.tsx` + test; Modify `session.ts`, `store.ts`,
`ControlDock.tsx`, `App.tsx`, tests.
- Produces: `session.sendText(text): boolean`, `session.setMic(on)`, `session.setSpeaker(on)`,
  `start({mic: boolean})`.
- [ ] Tests: Enter sends, Shift+Enter breaks the line, IME composition does not send
  (Vietnamese typing); refusal shows a toast and keeps the draft; denied microphone still
  starts a text session; Escape still stops while the composer has focus.
- [ ] Commit `feat(ui): chat by typing`.

### Task 6: History screen (web)
**Files:** Create `web/src/lib/history.ts`, `web/src/components/HistoryPanel.tsx` + tests;
Modify `StatusBar.tsx`, `App.tsx`.
- Consumes: Task 3 REST API.
- [ ] Tests: list newest first with date and title; open one shows the lines and actions;
  delete one and delete all ask first; empty and error states; text is rendered as text,
  never as HTML.
- [ ] Screenshots light and dark in the report. Commit `feat(ui): browse past sessions`.

### Task 7: Electron shell
**Files:** Create `desktop/{package.json,tsconfig.json}`, `desktop/src/{main,sidecar,settings,
tray,security,preload-setup}.ts`, `desktop/src/setup.html`, tests with vitest.
- Produces: `startSidecar(opts): Promise<{url: string, stop(): Promise<void>}>` which reads the
  `Open <url>` line; `saveKey(dir, key)`; CLI flag `--stop` posting to `/api/stop`.
- [ ] Tests: URL parsed, crash and busy port reported in Vietnamese, sidecar killed on quit,
  token never logged; key file 0600 and rejects newlines; navigation and foreign permission
  requests denied; second instance focuses the first.
- [ ] Screen share goes through the system picker (PipeWire); run it on this machine and
  report what works: tray, always on top, screen share, microphone.
- [ ] Commit `feat(desktop): Electron app around the local server`.

### Task 8: Package, CI, docs
**Files:** `desktop/electron-builder.yml`, `packaging/{skyhand.spec,60-skyhand-uinput.rules,
after-install.sh}`, `Makefile` (`app`, `package`), `.github/workflows/ci.yml`, `README.md`,
`.github/dependabot.yml`.
- [ ] `make package` yields `.deb` and AppImage; the deb installs the udev rule and depends on
  `wl-clipboard`; the AppImage prints what to install.
- [ ] Smoke test: the packaged sidecar serves `/healthz` from an empty directory.
- [ ] CI builds and tests `desktop/`. Commit `build: package the desktop app`.

### Task 9: Evaluation harness
**Files:** Create `scripts/eval.py`, `eval/tasks.json`, `tests/test_eval.py`.
- [ ] 30 tasks, each with the command and a checkable outcome from a test page served
  locally by the script (clicked element, typed value, scroll position).
- [ ] Refuses to run without `--yes-control-my-mouse`; stops on the first action outside
  the test page's window; report pass rate and median latency.
- [ ] Unit-test scoring with fakes. Running it for real is the user's call.
  Commit `test(eval): measure how often tasks succeed`.

### Task 10: Landing page
**Files:** `site/` (static, own `package.json`, Vite + Tailwind), tests; `ci.yml` builds it.
- [ ] Vietnamese with an English switch: hero, what it does, how to install (`.deb`,
  AppImage, API key), safety and approval, privacy (screen and voice go to Google; the free
  tier uses them to improve products), known limits.
- [ ] Claims only what the finished app does; no invented numbers, users or reviews; own name
  and artwork, not Apple's or OpenAI's.
- [ ] Screenshots come from the app with made-up data, never from the user's screen.
- [ ] Modern, polished design in the app's own visual language: read `web/src/index.css` and
  the components, reuse their colour tokens, Inter, glass surfaces, rounded corners, Orb and
  spring motion. It should look like the same product as the app, at Apple-like quality.
- [ ] Style reference chosen by the user: https://superwhisper.com. Study its layout, section
  order, spacing, type scale and motion before designing, and follow that structure. Learn
  from it only the UI style: no copied text, images, icons, code or brand. Headlines,
  wording, feature list, illustrations and demo content are skyhand's own, written from
  what skyhand does; nobody should mistake one product for the other.
- [ ] Light and dark, responsive, keyboard accessible, reduced motion respected; initial JS
  under 60 KB gzipped, no third-party requests.
- [ ] Not deployed: publishing is the user's decision. Commit `feat(site): landing page`.

### Finish
Whole-branch review on the strongest model, security review of the diff, one fix wave,
package and try the app here, open a PR. Merge only when the user says so.
