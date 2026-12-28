---
title: Privacy
description: What is sent to Google, when the screen is watched, and what stays on your computer.
group: use
order: 6
was: privacy
---

> Your voice and your screen are sent to Google. On the free tier, Google uses them to improve its products.

## What is sent to Gemini {#sent}

- your voice, while the microphone is on during a session;
- pictures of the whole screen during a session: when it has changed, at most one a second, and one more right after each action and when you begin to speak or send a message;
- before most clicks, the latest picture again, with the place around the click enlarged and what is to be clicked, to a second Gemini model;
- the messages you type;
- on COSMIC, the name and title of the active window after each action;
- the names of up to 8 installed applications, when a name that it wants to open fits several.

Before you start, close your password manager, secret files and private conversations.

## When the screen is watched {#watching}

In the app on COSMIC, from Start until the session ends, which it also does [by itself](sessions.md#idle) when you have been away. There is no dialog; the window says “Watching the screen”.

On other desktops the screen may stay shared between sessions, though no picture is sent then. **Stop sharing** ends that.

## What stays on your computer {#kept}

The API key, the settings, the history and the traces. Other programs that run under your account can read them.

## What a trace holds {#trace}

- the instructions and tools that the model was given, and the notes that Skyhand sent it during the session;
- each tool call: its arguments, so also the text it typed, whether you approved it, and the answer that the model got, with the **name and title of the active window**;
- durations, sizes, the token counts that Google reports, and why a connection was lost.

It holds no sound, no pictures, no API key and no access code. It never leaves your computer: no code sends it anywhere.

Traces are in the same unencrypted file as the [history](sessions.md#history). They are deleted after 30 days, when the next session starts, or with their session. `SKYHAND_TRACE=0` [keeps none](configuration.md#environment) from then on.

> The history on the screen during a session is on the screen that is sent to Google.
