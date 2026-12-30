# Changelog

The versions of Skyhand, the newest first, in the manner of [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
The 0.1 versions are alphas.

## [Unreleased]

## [0.1.1] - 2026-12-30

Not yet tried on a real COSMIC desktop.

### Added

- `scripts/eval_headless.py` runs the evaluation tasks in a hidden browser, without touching your mouse or screen. It uses API quota.

### Fixed

- At the default permission level a click that sends, pays or deletes now waits for your approval. Before, only an instruction guarded it, and
  Skyhand was seen to press “send” without asking. The check rests on what the model says it is clicking, so it can miss.
- At the default permission level Skyhand asks in words only before it deletes, sends, pays or overwrites existing content. It no longer asks before ticking a box, moving a slider, dragging or typing into an empty field.
- Small buttons that show only an icon are hit more often. Before most clicks a second, small Gemini model is shown the screen and the place
  around the point enlarged, and moves the point onto what was meant, by at most an eighth of the screen across and a fourteenth down. No look
  is taken at a control that Skyhand's model calls large and labelled.
- If that model does not find the target, would move the point further, or finds something too large for a button, nothing is clicked:
  Skyhand's model gets the new picture and chooses again. The third try at the same target and place goes where it points. Without an answer
  from the second model, the click is made and checked as before.
- A message typed as soon as a connection is made waits until the first picture of the screen is 0.75 s old. Sent sooner, the model
  answers before it has seen the screen and guesses where to click.
- Measured with `scripts/probe_icons.py` on made-up screens, before the limits and the refusals above, so not for them: in two runs of 90
  clicks, 70 hit against 35 without the look, and 54 against 38, the second run with many looks unanswered. The look also spoiled 12 of the
  62 clicks that were right without it, mostly by moving onto a neighbour. A look took about 1.5 s and 2,300 tokens of that model. The
  results themselves are not in the repository.

### Changed

- Where a standard keyboard shortcut does the job of a click, Skyhand is told to prefer it, under the same rules about asking.
- A picture of the screen goes to Gemini only when it has changed, when you begin to speak or send a message, and after each action. This saves tokens
  while the screen stands still. The trace of a session counts the pictures sent and skipped in each turn.

## [0.1.0] - 2026-12-27

### Added

- A setting for the language you speak (any, Vietnamese or English), so that noise is not taken for another.
- Several monitors on COSMIC, one at a time: `switch_screen` goes to another.
- Control of the mouse and keyboard by voice or by typed messages, through Gemini Live, on Pop!_OS COSMIC (Wayland).
- Approval of risky actions, by voice with a number or with a button, enforced by the program and not by the model.
- Three permission levels: Ask for everything, When needed (the default) and Full.
- STOP in the window, on the screen (COSMIC), in the tray, with `Esc`, by saying "stop" or "dừng", and with `skyhand --stop`.
- `open_app`: Skyhand starts an installed application by its name, without a shell, and asks first unless the application is known to be harmless.
  When the desktop's launcher closes before it has typed there, the model is led to this instead.
- A session ends by itself after 5 minutes without you and without an action (or 2, 10, 30 or never), after the computer has been asleep, and on COSMIC
  when the screen locks.
- Short waits: after an action only as long as the screen needs to settle.
- A history of past sessions as text, kept only on the computer.
- A trace of each session for 30 days, kept only on the computer: what the model was told, what it called, what it got back, and how long each step took.
  `SKYHAND_TRACE=0` keeps none. **Numbers**, in the history, sums them up.
- English and Vietnamese, chosen in Settings.
- A desktop app as a `.deb` and an AppImage for x86-64, and running from source in a browser.
- `skyhand --doctor`, which checks that the computer is ready.
- The licences of everything in the packages, in `THIRD_PARTY_NOTICES.txt` next to the program.

### Known limits

- It can still click the wrong thing, above all small icon buttons and rows close together.
