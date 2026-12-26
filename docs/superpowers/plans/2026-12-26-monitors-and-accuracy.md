# Two monitors and click accuracy: plan

**Spec:** ../specs/2026-12-26-two-monitors-design.md (approach A, approved by the maintainer).

## Global constraints

- AGENTS.md holds: no real input, no real screen capture, no key or history content printed. No push.
- One monitor behaves exactly as before.
- English code, docs and commits; no attribution lines in commits. UI text in `en` and `vi`.
- `make lint test build` passes before a task is done.

## Review focus

1. Keys or text reaching a window on the screen that the model does not see.
2. An approval given for one screen being used on another.
3. A monitor plugged or unplugged during a session.
4. The user moving the pointer to the other screen between two actions.
5. Screens side by side, stacked, or of different sizes and scales.

## Task 1: more than one monitor

Files: `wayland.py`, `screen.py`, `input.py`, `server.py`, `tools.py`, `live.py`, `windows.py` as needed, their tests, docs.
As the spec says. The trial on the real desktop has not run (the second monitor was off), so keep the two unproven things behind
small seams: how the pointer crosses, and how the screen with the pointer is learnt. Add `scripts/try_monitors.py`, which the
maintainer runs to prove both; it moves the pointer, saves no pictures and prints a plain verdict.

## Task 2: click accuracy

The maintainer: it often does not press the right button. Measured on synthetic screens: the media resolution makes no difference
(8/10 both); right targets are hit within 1-3 pixels; the misses are a wrong row in a dense list. Find what does help, by
measurement on synthetic screens (thinking level, instruction, picture size or quality, a zoom step), and build only what the
numbers support. Do not trade safety for it, and report the added delay. If nothing helps, say so and change nothing.

Order: the two run side by side; Task 1 is merged first. Then one review of the whole branch.
