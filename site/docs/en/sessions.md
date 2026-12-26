---
title: Sessions and history
description: How a session starts and ends, and what is saved about it on your computer.
group: use
order: 5
was: sessions
---

A session runs from **Start** to **End**. Closing the app's window also ends it and turns control off, but the app stays in the tray until you choose **Quit**.

On COSMIC, Skyhand's window minimises itself before it acts and comes back when it needs your approval. If you open it while control is on, actions wait until you go to another window, speak, send a message or turn control on again.

A new session does not remember the last one.

## A forgotten session ends by itself {#idle}

After 5 minutes in which you say and type nothing and Skyhand does nothing, the session ends and control turns off, so your voice and screen no longer go to Google. The window says why. Only you can start a new session.

- Choose another time in **Settings** while there is no session: 2, 5, 10 or 30 minutes, or never.
- An action that is running, or waiting for your approval, is finished first.
- Skyhand's own voice and its echo do not count as you. Other people or a television near the microphone do.
- If the computer has been asleep, the session ends as soon as it wakes, whatever you have chosen.
- On COSMIC the session ends at once when the screen is locked, by you or by itself, whatever you have chosen. It also ends if Skyhand can no longer tell whether the screen is locked.

> On other desktops, or if Skyhand says that it cannot notice a lock, locking the screen may not end the session. Press **End** or **STOP** before you leave.

## History {#history}

Skyhand saves the text of each session: what you said and typed, the answers, the actions, your approvals, and what turned control on or off. It saves no sound or pictures.

The **History** button lists the 100 newest sessions. You can delete one or all of them while control is off.

> Text that Skyhand typed into other apps is in the history too, and the file is not encrypted: `~/.local/share/skyhand/history.db`.

## Trace {#trace}

With each session Skyhand also keeps a trace for 30 days: what the model was told, which tools it called with what, what it got back, and how long each step took. See [what it holds](privacy.md#trace).

A trace goes with its session when you delete that. To keep none, set `SKYHAND_TRACE=0` as described under [Configuration](configuration.md#environment).
