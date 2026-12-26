# More than one monitor: design

Status: approach A picked by the maintainer. The rest waits for approval and for the trial below.

## Why

With more than one monitor, control stays off (`server.py`, `show_screen`), so Skyhand does nothing on a two-monitor desk.

## Goal

Skyhand works on every monitor, one at a time, and moves between them by itself.

Not goals: one picture of the whole desk, moving or dragging windows across monitors, a setting to pin a monitor.

## Approaches

| | What it does | Trade-off |
|---|---|---|
| **A. One screen at a time (picked)** | Looks at one monitor, switches when it needs to | Full sharpness and no extra tokens; never sees both at once |
| B. Both in one picture | Always sees everything | Smaller text, more missed clicks, more tokens |
| C. A monitor chosen in settings | Works only there | Simple, but the user carries windows to it |

## What limits it

- The capture client takes the first output only (`wayland.py`, `_open_session`).
- COSMIC maps the absolute pointer onto the output that already has the pointer (`cosmic-comp`, `src/input/mod.rs`, `PointerMotionAbsolute`).
  Only relative motion crosses from one output to another.

## Design

- **Screens.** Read each output's position and size. Call them by where they are (left, right, top, bottom).
- **Which one it looks at.** At the start, the one with the pointer. After that, the one it is on until it switches or the user moves the pointer
  to another.
- **Switching.** A tool, `switch_screen`, offered only with more than one monitor. Its answer is a picture of the new screen.
- **Getting there.** Repeated relative steps towards the screen, on the relative device that exists already, then the usual absolute glide.
- **Safety.** Keys and text are sent only if the active window is on the screen being looked at. An approval holds for the screen it was asked about.
  Plugging or unplugging a monitor ends control, as today, until the user turns it on again. STOP stays on the screen being worked on.
- **One monitor** behaves exactly as now.

## The trial, before any of it is built

A script on the real desktop, about a minute, with both monitors on. It moves the pointer and saves no pictures.

1. Do relative steps reach the other monitor from any starting point, and do absolute positions then land there?
2. Does the compositor say which output has the pointer (the cursor session of `ext-image-copy-capture-v1`)?

If 2 fails, Skyhand starts on the first monitor and steps to its screen before every pointer action. If 1 fails, this design is void.

## Tests

The fake compositor gains a second output; the fake devices record the relative steps. No test uses real input or capture.
The switch itself is checked by hand on two monitors.
