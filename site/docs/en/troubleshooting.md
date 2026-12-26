---
title: Troubleshooting
description: Common problems and how to fix them.
group: help
order: 1
was: trouble
---

Start with the [check](install.md#doctor).

| What you see | What to do |
| --- | --- |
| “Skyhand needs one more step” | Run the commands that it shows, then press **Try again**. They are also printed in the terminal. |
| No access to `/dev/uinput`, though the rule is installed | Restart the computer. |
| “Port 8765 is in use” | Another Skyhand is running. If it is the background service: `systemctl --user stop skyhand`. |
| The AppImage says that it cannot use Chromium's sandbox | Install the .deb. |
| The API key is missing, or Gemini refused it | End the session, wait a few seconds and paste a key in **Settings**. |
| The free Gemini quota is used up | Try again later. |
| Control stays off because of a second screen | Leave only one screen on, or use the app on COSMIC, with the screens side by side or one above the other. |
| Control went off when a screen was plugged in or out | Turn it on again. |
| Skyhand types no keys | It cannot tell which window is focused. Make sure that this is a Wayland session. |
| It says that an application could not be started | Open it yourself. Skyhand starts applications with `systemd-run --user`, which needs systemd 254 or newer. |
| It does not click where a video is playing | Pause the video, or click yourself. |
| It hears its own voice | Wear headphones. |
| `make setup` says that Node.js does not fit | Install Node.js 22.22.2+, 24.15+ or 26+. |
| `make package` fails because `/dev/uinput` is missing or not writable | The packages are built; only the check failed. Add `CHECK_FLAGS=--without-input`. |

Still stuck? [Open an issue]({{repo}}/issues) with the output of the check. Never post your API key or the link that Skyhand prints.
