# skyhand — design

Status: written 2026-12-23. The owner asked for the plan to be written and pushed directly.
Items marked **(assumption)** were chosen by the author and are open to change.

## Intent
A personal, Skydive-like assistant: talk to it (Vietnamese or English) while it watches the
screen as a continuous stream, and it moves the mouse, clicks and types on the desktop.

## Goals
- Full-duplex voice with barge-in. No push-to-talk, no screenshot-per-step request loop.
- Screen streamed continuously (1 frame/s, the Live API maximum).
- The model that watches the screen is the model that calls the input tools.
- Runs on the owner's machine: Pop!_OS 24.04, COSMIC, Wayland.
- Costs nothing: Gemini Live API free tier.

- A polished, modern web UI (owner's request).

## Non-goals (assumption)
Multi-monitor, macOS/Windows, several users, remote access, packaging, saved history,
a second "planner" model.

## Anti-goals
- Acting while control is switched off.
- Any web page or LAN host being able to drive the mouse or keyboard.

## Constraints
- Video input is at most 1 fps: fast motion and short-lived text are missed.
- Free-tier data is used by Google to improve its products. The README must say so.
- Free-tier limits can change; on `RESOURCE_EXHAUSTED` show the error and stop.
- An audio+video session without context compression ends after 2 minutes.

## Approaches
| Approach | Trade-off |
|---|---|
| **A. Gemini Live + local executor (chosen)** | Free; one model sees and acts. 1 fps; click accuracy unproven. |
| B. OpenAI GPT-Live + computer-use backend | Likely better at clicking; paid per minute; action loop is screenshot-based. |
| C. Local open model | Private and free; a 4 GB GPU is judged too small for realtime. |

A was chosen because the owner asked for a free option.

## Shape
Browser page (mic with echo cancellation, speaker, `getDisplayMedia`, controls)
⇄ WebSocket on 127.0.0.1 ⇄ Python server ⇄ Gemini Live
Server → tool calls → safety guard → uinput virtual pointer/keyboard.

The browser does the media work because it already provides echo cancellation and the
Wayland screen-share portal. The API key stays on the server.

The UI is React + TypeScript + Tailwind + shadcn/ui + Motion, built to static files that
the Python server serves. It should feel like a native macOS app (owner's request), in light and dark, with Vietnamese copy
and an audio-reactive orb **(assumption)**. Fast and smooth, well tested, with performance budgets
and security requirements as listed in the plan (owner's request).

## Safety
- Server binds to 127.0.0.1 only; WebSocket requires a per-run token and a matching Origin.
- Control starts **disarmed**; the user arms it in the UI.
- STOP (button, or `POST /api/stop` bound to a desktop shortcut) disarms immediately.
- At most 15 actions without the user speaking again **(assumption)**.
- Blocked key combos: ctrl+alt+delete, ctrl+alt+f1…f12, any combo with `sysrq`.
- Residual risk: text on screen can try to instruct the model (prompt injection). The system
  instruction tells it to obey only the user's voice, which reduces but does not remove this.

## Success
On the owner's machine: say "mở trình soạn thảo và gõ xin chào" and it happens; say "dừng"
or press STOP and it stops; a 10-minute session survives without manual reconnect.

## Open risks, checked before relying on the app
1. Do uinput absolute coordinates land correctly under COSMIC?
2. Is `gemini-4-live` accurate enough at locating targets? Bar **(assumption)**: ≥ 8 of 10
   clicks on 48 px targets.
If 1 fails, try the XDG RemoteDesktop portal. If 2 fails, revisit approach B or add a
grounding model.
