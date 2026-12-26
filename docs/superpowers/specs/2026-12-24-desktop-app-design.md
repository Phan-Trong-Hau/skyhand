# skyhand v2: desktop app, history, typed chat

## Intent
The user wants a real desktop app (like ChatGPT Skydive), not a browser tab; to keep and
reread past sessions; to type as well as speak; and faster,
working actions. v1 spec still holds unless changed here.

## Scope
1. Spoken approval works with the real API (today the pending call is refused ~0.2 s
   after the phrase starts).
2. Faster: no fixed 1 s wait after every action; shorter end-of-speech detection.
3. Session history: list, read, delete.
4. Typed messages; a session works with the microphone off.
5. Electron app with tray, API key setup, `.deb` and AppImage; no Python or browser needed.
6. Task evaluation harness with synthetic voice.
7. Security review of the whole change.

Out of scope: new tools (open app by name, habits), Windows/macOS, resuming an old
conversation with the model (history is read only), auto-update, code signing.

## Approach
Electron shell around the existing Python server, shipped as a PyInstaller sidecar. The
window loads the server's page from 127.0.0.1 with its token, so the Origin, Host and
token checks stay as they are.
- Rejected: Tauri (WebKitGTK screen capture on Linux is unreliable).
- Rejected: rewriting the backend in Node (throws away 616 tests and the safety gate).

## Decisions
- **History** is SQLite at `$XDG_DATA_HOME/skyhand/history.db` (file 0600, dir 0700).
  It stores text only: what was said or typed, the model's transcript, actions and
  approvals. Never audio, frames, the API key or the token. Typed text the model put into
  other apps is in it, so the UI offers delete one and delete all. A storage failure warns
  and never stops a session.
- **Typed message** counts as the user speaking (resets the action budget, "dừng"/"stop"
  disarms). The model controls the desktop, including this window, so a message is
  refused while an action runs or within 2 s after one, or when it repeats text the model
  typed with `type_text` in this session. Typed words never approve a pending call; the
  button does.
- **Spoken approval:** diagnose against the real API first. Whatever the cause, the rules
  stay: only the exact phrase with the current code approves; STOP, another phrase or the
  30 s timeout refuses; nothing runs without approval.
- **Global shortcut:** this COSMIC has no GlobalShortcuts portal. The app installs
  `skyhand --stop`, to be bound in COSMIC's keyboard settings. Tray menu and window STOP
  remain.
- **Screen**: the server captures it through ext-image-copy-capture-v1, as the portal's dialog came back on every launch and the
  owner wants none. The page only asks for each picture. Without the protocol the page uses `getDisplayMedia` as before.
- **Window** asks to stay on top; if the compositor ignores it, that is a documented limit.
- **Electron hardening:** contextIsolation, sandbox, no nodeIntegration, navigation and
  new windows blocked, permissions (media) granted only to the server's origin.
- **API key** is typed into an app setup window and written to
  `$XDG_CONFIG_HOME/skyhand/.env` (0600). It is never sent to the page served by Python.

## Done means
All tests and CI green; the packaged app starts on this machine, connects to Gemini,
takes a typed and a spoken command, approves Enter both ways, and shows the session in
history.
