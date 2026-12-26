---
title: HTTP API
description: Every endpoint of the local server, with its access rules and answers.
group: reference
order: 3
---

The server listens on `http://127.0.0.1:8765`. The port is fixed. It is made for Skyhand's own page: there is no promise of stability.

## Access {#access-rules}

- `Host` must be `127.0.0.1:8765` or `localhost:8765`, or the answer is 400.
- Endpoints marked “token” need the header `X-Skyhand-Token`, or the answer is 401. The token is what follows `#` in the link that Skyhand prints.
- A foreign `Origin` gets 403.
- Errors are `{"ok": false}`.

## Endpoints {#endpoints}

| Request | Token | Answer |
| --- | --- | --- |
| `GET /healthz` | no | `{"ok": true}` |
| `POST /api/stop` | no | Turns control off. `{"ok": true}` |
| `GET /api/level` | yes | `{"level": "needed", "stops": 0}`; `stops` counts how often the user has pressed STOP |
| `PUT /api/level` | yes | Body `{"level": "ask"}`, `needed` or `full`. `{"level": "ask", "saved": true}`; 409 if it may not be raised now |
| `GET /api/key` | yes | `{"set": true, "locked": false}`; never the key |
| `PUT /api/key` | yes | Body `{"key": "…"}`. `{"set": true}`; 409 while locked, 503 if not saved |
| `GET /api/hearing` | yes | `{"hearing": "any"}`: which language the user speaks: any, vi or en |
| `PUT /api/hearing` | yes | Body `{"hearing": "vi"}`. 409 during a session, 503 if not saved |
| `GET /api/idle` | yes | `{"minutes": 5}`: after how long a forgotten session ends; 0 is never |
| `PUT /api/idle` | yes | Body `{"minutes": 10}`: 2, 5, 10, 30 or 0. 409 during a session or for 2 seconds after it, 503 if not saved |
| `GET /api/language` | yes | `{"language": "en"}` |
| `POST /api/language` | yes | Body `{"language": "vi"}` or `en`. 409 during a session, 503 if not saved |
| `GET /api/screen` | yes | `{"server": true}` if the server can capture the screen |
| `POST /api/show` | yes | Brings Skyhand's window up. `{"ok": true}` |
| `GET /api/sessions` | yes | `{"sessions": […]}`, the 100 newest: `id`, `started_at`, `ended_at`, `title`, `count` |
| `GET /api/sessions/{id}` | yes | `{"id": 1, "entries": […]}`: `at`, `kind`, `data`; 404 if unknown |
| `GET /api/sessions/{id}/trace` | yes | `{"id": 1, "trace": […]}`: `at`, `kind`, `data`, the oldest first; empty if none was kept, 404 if unknown |
| `GET /api/stats` | yes | Numbers from the traces: connections, turns, calls by tool, approvals, days. `?days=7`: 1 to 30, 30 by default. `tokens` and `cost_usd` are `null` while they are not measured |
| `DELETE /api/sessions/{id}` | yes | `{"ok": true}`; 409 while control is on, 404 if unknown |
| `DELETE /api/sessions` | yes | Deletes all. 409 while control is on |

An invalid body or number of days gets 400. If the history cannot be read, the answer is 503.

## Example {#example}

```sh Read the level
curl -H "X-Skyhand-Token: $TOKEN" http://127.0.0.1:8765/api/level
```
