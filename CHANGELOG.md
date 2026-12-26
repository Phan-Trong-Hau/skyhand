# Changelog

The versions of Skyhand, the newest first, in the manner of [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
0.1.0 is an alpha.

## [Unreleased]

### Added

- A setting for the language you speak (any, Vietnamese or English), so that noise is not taken for another.
- Control with more than one monitor on COSMIC, one at a time: `switch_screen` goes to another. Not yet tried on real monitors:
  `scripts/try_monitors.py` does that.

### Fixed

- Skyhand answers in the language you speak.
- Clicks hit small buttons that show only an icon far more often. Before a click a second, small Gemini model looks at the place enlarged and
  moves the point onto what was meant: on made-up screens 43 of 55 clicks hit, before 26 of 55. It takes about 1.3 s more for each click (at most 3 s)
  and about 2,400 tokens of that model. The free tier allows about 1,000 such looks a day; after that, clicks go where they went before.
- Clicks land closer to their target after the screen has changed: the model now gets the pictures in high resolution. This uses more tokens.

## [0.1.0] - 2026-12-26

### Added

- Control of the mouse and keyboard by voice or by typed messages, through Gemini Live, on Pop!_OS COSMIC (Wayland) with one monitor.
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
