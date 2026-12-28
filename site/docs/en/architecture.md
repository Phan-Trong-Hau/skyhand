---
title: Architecture
description: The processes, the path of one action, and the tools that the model can call.
group: reference
order: 1
---

```text Processes
page (web/), in the Electron app or a browser
  |  WebSocket /ws
server (src/skyhand/)  <-->  Gemini Live
  |-- /dev/uinput, wl-copy   mouse, keyboard, paste
  |-- Wayland socket         capture, active window, STOP
  `-- home folder            key, level, language, history, traces
```

- **Server**: Python, FastAPI, on `127.0.0.1:8765`. It holds the Gemini session, the approvals and the input devices, and serves the page. One page can be connected at a time.
- **Page**: React. It plays and records sound, shows requests and asks for pictures. In a browser it also captures the screen.
- **App**: Electron. It starts the server as a child process, reads the link from its output, and adds a window and a tray icon.

## The path of one action {#action}

1. The page sends sound in chunks of about 40 ms. Gemini gets a picture only when the screen has changed, at most one a second; the current one also when you begin to speak or send a message.
2. Gemini calls a [tool](#tools). Calls run one at a time.
3. `live.py` decides whether the call needs approval (`_is_risky`) and asks the page.
4. Skyhand's own window goes out of the way. Unless `control` is `large_labelled`, a small Gemini model then looks at the place around a click enlarged and moves the point onto the `target` (`aim.py`), a limited way. If it does not find the target, or the move or the size of what it found is implausible, nothing is clicked and Gemini chooses again; the third try at the same target and place goes where Gemini points. Without an answer (each of two such models has 2.5 seconds, and one that says it is over its quota is left alone for a minute) the point stays. A click needs a current picture; an approved one also needs an unchanged target.
5. `tools.py` checks the arguments; `safety.py` checks blocked keys, control and the action limit.
6. `input.py` sends the input through uinput, or opens the application. Text is pasted with `wl-copy` and Ctrl+V. STOP aborts it midway.
7. After 0.2 to 0.6 seconds the result goes back with a new picture. It says only that the input was sent, never that it worked.

## Tools {#tools}

Coordinates are integers from 0 to 1000 across the screen, from the top left.

| Tool | Arguments |
| --- | --- |
| `move` | `x`, `y` |
| `click` | `target` (what it clicks, in words), `x`, `y`, `button` (`left`, `right`, `middle`), `count` (1 or 2), `control` (`large_labelled`, `icon`, `other`) |
| `drag` | `x1`, `y1`, `x2`, `y2` |
| `scroll` | `x`, `y`, `dy` (-10 to 10, positive scrolls down) |
| `type_text` | `text` (at most 2,000 characters) |
| `press_keys` | `keys` (1 to 4 names, such as `["ctrl", "c"]`) |
| `open_app` | `name`, of an installed application |
| `switch_screen` | `screen`: `left`, `right`, `top` or `bottom`. Offered only with several monitors |

`open_app` uses the `.desktop` entries that a launcher would show. A name that fits several is refused, with the candidates. If the application has a window, Skyhand switches to it (on COSMIC); otherwise systemd starts the entry's command, without a shell and without anything from the model in it. The answer says whether the window was seen: `active`, `open` or `not seen`.

## Screen capture {#capture}

The server captures through `ext-image-copy-capture-v1` where the compositor has it, as COSMIC does, with no dialog. Otherwise the page uses `getDisplayMedia`. The page asks for each picture, so a page that hangs also blinds the model.

## Several monitors {#monitors}

On COSMIC Skyhand works on one monitor at a time: at first the one with the pointer, then the one that the model asks for with `switch_screen` or that you move the pointer to. Pictures, clicks, keys and the STOP button are all for that one. The pointer crosses in small relative steps, and the compositor is asked anew which monitor has it before each press. If that is not certain, nothing is pressed.

## Connection {#connection}

After a lost connection the server resumes the Gemini session, waiting 1, 2, 4 and then 8 seconds between attempts. An invalid key or a used-up quota ends the session at once.

## Trace and evaluation {#trace}

`live.py` tells `trace.py` of each step of a session. The records go to the history file on a thread of their own, so a slow or full disk delays no action and no STOP; a failure ends the trace, not the session. `stats.py` turns them into the numbers of `GET /api/stats`. What a trace holds is under [Privacy](privacy.md#trace).

A trace knows that input was sent, not that it worked. Only the evaluation, `scripts/eval.py`, can say how often tasks succeed: it runs them on a page that reports what has reached it.
