---
title: WebSocket protocol
description: The messages between the page and the server on /ws.
group: reference
order: 4
---

`ws://127.0.0.1:8765/ws?token=…` opens a session with Gemini. Add `&screen=server` to have the server capture the screen. The `Origin` must be the page's own.

The types are in `web/src/lib/protocol.ts`, which mirrors `src/skyhand/protocol.py`.

## From the page: JSON {#client-json}

Anything malformed is ignored without an answer.

| Message | Meaning |
| --- | --- |
| `{"type": "arm"}` | Turn control on |
| `{"type": "arm", "stops": 0}` | The same by itself at the start, at Full only; refused if STOP has come since `stops` was read |
| `{"type": "stop", "by": "button"}` | Turn control off. `by` is optional: `button`, `switch`, `esc` or `monitor` |
| `{"type": "pause"}`, `{"type": "resume"}` | Control off while the user chooses a level, then on again unless something else has stopped it |
| `{"type": "confirm", "id": "…", "allow": true}` | Answer a request |
| `{"type": "text", "text": "…"}` | A typed message, at most 2,000 characters |
| `{"type": "mic", "on": true}`, `{"type": "speaker", "on": true}` | Ask to switch the microphone or the speaker |

## From the page: binary {#client-binary}

One tag byte, then the payload.

| Tag | Payload |
| --- | --- |
| 1 | Sound: PCM, 16 kHz, mono, signed 16-bit little-endian; at most 32,000 bytes |
| 2 | A picture of the screen, JPEG |
| 3 | A grey copy of the next picture, 384×216, one byte a pixel; sent before it |
| 4 | Nothing: asks the server for a picture, with `screen=server` |

## From the server {#server}

Binary messages are Gemini's voice: PCM, 24 kHz, mono, 16-bit. JSON messages have a `type`:

| Type | Fields |
| --- | --- |
| `status` | `state` (`connecting`, `connected`, `reconnecting`, `error`), `detail` |
| `transcript` | `who` (`user`, `model`), `text`, a piece of speech; `typed` for a whole typed message |
| `turn_complete`, `interrupted` | none |
| `acting` | `value`: an action begins or has ended |
| `action` | `id`, `name`, `args`, `result` (`{"ok": true}` or `{"error": "…"}`); for `open_app` also `window` |
| `confirm_request` | `id`, `name`, `args`, `code`, `voice`; for some also `typed`, `typed_before`, `typed_edited`, `frame`, `jpeg` |
| `confirm_voice` | `id`, `state`: `off` (only the button approves now) or `repeat` |
| `confirm_closed` | `id`, `allowed` |
| `confirm_done` | `id`: the wait after Allow is over |
| `armed` | `value`: whether control is on; `by` (`idle`, `suspend`, `lock`) if a session that ends by itself turned it off, or `monitor` if the monitors changed |
| `session_ended` | `reason` (`idle`, `suspend`, `lock`), `minutes`: the session has [ended by itself](sessions.md#idle) |
| `level` | `level` |
| `mic_answer`, `speaker_answer` | `on`, `allowed` |
| `text_refused` | `reason`: `busy` or `echo` |
| `screen` | `watching`, `many` (several monitors that cannot be told apart) |
| `stop_button` | `shown`: whether STOP is on the screen |
| `warning` | `code`: `history`, `windows`, `lock` (a locked screen will not be noticed) or `monitors` (they changed, so control is off) |

## Limits and close codes {#close}

A message can have 1 MiB.

| Code | Reason |
| --- | --- |
| 1008 | Wrong host, origin or token; refused before the upgrade |
| 1009 | Message too big |
| 1011 | Internal error |
| 1013 | Another page is connected |
