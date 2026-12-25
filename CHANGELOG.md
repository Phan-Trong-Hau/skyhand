# Changelog

The versions of Skyhand, the newest first, in the manner of [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Nothing has been released yet: what is below will be 0.1.0.

## [Unreleased]

### Added

- Control of the mouse and keyboard by voice or by typed messages, through Gemini Live, on Pop!_OS COSMIC (Wayland) with one monitor.
- Approval of risky actions, by voice with a number or with a button, enforced by the program and not by the model.
- Three permission levels: Ask for everything, When needed (the default) and Full.
- STOP in the window, on the screen (COSMIC), in the tray, with `Esc`, by saying "stop" or "dừng", and with `skyhand --stop`.
- A history of past sessions as text, kept only on the computer.
- A trace of each session for 30 days, kept only on the computer: what the model was told, what it called, what it got back, and how long each step took.
  `SKYHAND_TRACE=0` keeps none.
- English and Vietnamese, chosen in Settings.
- A desktop app as a `.deb` and an AppImage for x86-64, and running from source in a browser.
- `skyhand --doctor`, which checks that the computer is ready.
