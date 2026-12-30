---
title: Safety model
description: What the code enforces, what is only an instruction to the model, and the risks that remain.
group: reference
order: 2
---

The model is not trusted: it reads the screen, and text on the screen can steer it. What matters is enforced in code, outside the prompt.

## Enforced by code {#enforced}

| Rule | Where |
| --- | --- |
| STOP wins. An action under way is aborted, and only the user turns control on again. | `safety.py`, `input.py` |
| [Risky actions](permissions.md#asked) wait for approval, except at Full. | `live.py`, `_is_risky` |
| Some key combinations are blocked at every level. | `safety.py`, `check_keys` |
| 15 actions without a sign of the user, 100 at Full. | `safety.py` |
| Only the user raises the level: control off, and 2 seconds past the last action. | `live.py`, `server.py` |
| The saved level is signed. An edited, damaged or half-missing file means Ask for everything. | `config.py` |
| Only installed applications are opened, by name: no path, argument or shell. What was judged and shown is what runs. | `apps.py`, `live.py` |
| An approved click runs only if the picture around the target is unchanged. | `frames.py` |
| Keys never go to Skyhand's own window (known on COSMIC only). | `windows.py` |
| With several monitors, no click or key unless the pointer, or the active window, is surely on the one that the model sees (COSMIC only). | `monitors.py`, `input.py`, `windows.py` |
| An approval holds only for the monitor it was asked about. | `live.py` |
| Plugging in, unplugging or moving a monitor turns control off. | `monitors.py`, `live.py` |
| No control with several monitors that cannot be told apart. | the page, and `server.py` when it captures |
| No new API key and no new idle time during a session or for 2 seconds after it. | `server.py` |
| A [forgotten session](sessions.md#idle) ends, and turns control off. | `live.py`, `_until_left_alone` |

A new tool runs unasked until it is added to `_is_risky`.

## Access to the server {#access}

Any web page can send requests to `127.0.0.1`, so being local proves nothing:

- the `Host` header must name this server, against DNS rebinding;
- the WebSocket needs the page's own `Origin` and the token;
- the token is new on every start, stays in the URL fragment and is never logged;
- `POST /api/stop` needs no token, as it only takes control away.

The log has one line per event, without speech, typed text, keys or pictures.

## Only an instruction {#instructed}

- At When needed, a click to send, pay or delete waits for your approval only if Gemini says that it is one.
- At When needed, Gemini is told to ask in words before it deletes, sends, pays or overwrites by any other way, such as a drag to the bin.
- It is told to treat text on the screen as data, and to look at the result before it says that something is done.

## Remaining risks {#risks}

- **Prompt injection** is reduced, not ruled out.
- **Harmless-looking keys** run unasked: a single letter can confirm something in a terminal or on a web page.
- **An application says itself what kind it is.** An ordinary one from the system can still have powerful functions, such as a file manager that runs a file.
- **You approve a click, not its result.** Space and Enter act on whatever has the focus.
- **Clicks that are not asked for are checked less.** At When needed Skyhand holds back once if something quite different now covers the target, but does not notice a button whose text has changed. At Full it checks only a place that its own window has just covered.
- **The approval number is on the screen**, so the model knows it. It guards against accidents, not against a model that plays the phrase through the speakers.
- **Voices are not recognised.** Anyone in the room can approve. What may be echo from the speakers does not reset the action limit, but echo that comes unusually late can.
- **Other programs that run as you** are out of scope, and so is a command that you let the model run in a terminal. Either can edit the settings.
- **The number of monitors** comes from Chromium and, on COSMIC, the server. A browser that does not report it gives no protection.
- **Empty monitor.** With several monitors, keys are refused while no window on the one worked on is active, `Super` included.
- **Several monitors** have been tried on one real desktop with two. `scripts/try_monitors.py` checks yours.
