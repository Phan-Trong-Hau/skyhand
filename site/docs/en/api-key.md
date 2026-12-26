---
title: API key
description: Create a Gemini API key and put it in Settings.
group: begin
order: 3
was: key
---

1. Create a key in [Google AI Studio](https://aistudio.google.com/apikey).
2. Open **Settings**, the gear at the top right.
3. Paste the key and press **Save key**. The next session uses it.

The key is saved in `~/.config/skyhand/.env`, which only your user account can read. The page never gets it back.

It cannot be changed during a session or for 2 seconds after one, so that the AI cannot change it. A command that edits the file directly still can.

## From source {#model}

You can also copy `.env.example` to `.env` in the source folder and fill in `GEMINI_API_KEY`. See [Configuration](configuration.md#environment) for what wins, and for how to name another model.
