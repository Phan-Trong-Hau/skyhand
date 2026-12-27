# skyhand v3: measurable, extensible, multi-provider

## Intent
Build skyhand the way an AI platform company would: know from data whether it works, let users add tools without
weakening the safety rules, and not depend on one model. Approved by the owner in this order: A measure, B extend,
C providers. The earlier specs and the safety rules in `AGENTS.md` hold unless changed here.

## Goals
- **A.** Every session leaves a local trace: what the model was given, called and got back, how long each step took, and
  the tokens the API reported. The app shows it. The evaluation gives success rates with their uncertainty and says
  whether a change made things worse.
- **B.** The user can add MCP servers and skills. Every tool passes the same levels, approval, STOP and action limit.
- **C.** `live.py` no longer knows Gemini. A second backend passes the same tests.

## Non-goals
Cloud telemetry, accounts or a hosted dashboard; a success rate for everyday sessions (the program knows that input was
sent, not that it worked); an MCP server or skill store; remote MCP servers and OAuth; running scripts that come with
skills; automatic choice of provider; Windows, macOS, X11.

## What the official docs say (read 2026-12-25)
| Fact | Consequence |
| --- | --- |
| Gemini sends `usageMetadata` "periodically": prompt, cached, response, tool and thought tokens, some by modality [G1] | Tokens can be recorded. Whether messages add up or replace each other is **not** documented |
| Each turn is billed for the whole context window; transcripts are billed as output text on top [G2] | Cost grows with session length. We show an estimate, never "the bill" |
| `gemini-4-live`, per 1M tokens: in $0.75 text, $3 audio, $1 image/video; out $4.50 text, $12 audio; free tier $0, used to improve Google's products [G3] | Prices are a dated table in the code. The tier is not known, so the label says "at paid prices" |
| `gemini-4-live` allows `BLOCKING` tools only with `MINIMAL` thinking [G4], as we use it. `tools` can be replaced in an open session on `gemini-4-live` and `gemini-live-1` [G5] | Our calls rely on `BLOCKING`: it becomes a provider capability. We still fix the tool list per session |
| MCP is at revision 2026-07-28: stateless, no `initialize`, servers send no requests; older servers need a fallback [M1] | Use the official Python SDK (`mcp` 2.4.1 supports it, and resolves with our dependencies) instead of writing a client |
| MCP: annotations are untrusted unless the server is trusted; clients should show the inputs, ask, set timeouts, log [M2]. One-click setup of local servers must show the exact command and get consent [M3] | The gate below |
| Skills over MCP is a final extension, but SDK and host support is still being built [M4] | Local skill folders first |
| OpenAI `gpt-realtime-2.1`: text, audio and image in, 128k context [O1]; audio is 24 kHz; pictures are items in a user message; tool output is a string [O2]; tokens come in `response.done` [O3] | No video stream and no picture in a tool result, unlike Gemini. The interface must not assume either |
| Its price per 1M: audio $32 in, $64 out; image $5 in [O4] | About 10 times Gemini's audio input price |

## Stage A: measure

### Approaches
1. **Trace table in `history.db`, own dashboard. Chosen.** One file, one writing thread, one way to delete: a foreign key
   removes the trace with its session. It already has mode 0600, `secure_delete` and the redaction of our secrets.
2. OpenTelemetry to a collector (Langfuse, Phoenix). Rejected: a second service to install, and an exporter is one setting
   away from sending what the user said to another computer. The records below can be exported later.
3. JSON Lines, one file per session. Rejected: "delete all" would have to keep two stores in step.

### Data model
```sql
CREATE TABLE trace (
    id INTEGER PRIMARY KEY,
    session_id INTEGER NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
    at REAL NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL  -- JSON
);
```
What was said stays in `entries` and is not copied; the reader merges both by time.

| `kind` | `data` |
| --- | --- |
| `connect` | `provider`, `model`, `app` (version), `level`, `language`, `resumed`, `instruction`, `tools`: all that the model is set up with. Never the resumption handle, which opens the session |
| `connected` | `ms` |
| `lost` | `detail` (type, code and known marker, as today; never the message), `fatal` |
| `note` | `text` of a `[skyhand]` message to the model |
| `turn` | `n`, `first_ms`, `audio_in_ms`, `audio_out_ms`, `frames`, `frame_bytes`, `frames_skipped`, `end`: `complete`, `interrupted` or `lost` |
| `call` | `id`, `turn`, `name`, `args`, `risky`, `approval` (`null`, `voice`, `button`, `refused`), `wait_ms`, `approval_ms`, `act_ms`, `look_ms`, `total_ms`, `result`, `told` (what the model got), `picture_bytes`, `withdrawn` |
| `usage` | `turn`, `prompt`, `cached`, `response`, `tool`, `thoughts`, `total`, and `prompt_by`, `cached_by`, `response_by`, `tool_by`: `{"audio": 120}`. Numbers as reported, not added up |

- `first_ms` runs from the end of the user's input to the model's first audio or call. For speech that end is estimated
  (transcript time minus 500 ms), so it compares versions; it is not a stopwatch.
- Time spent waiting for the user's approval is separate and never counts as latency.
- Cost is computed when read. It stays "not measured" until a probe of the real API has shown how usage messages add up,
  and for a model without a price.

### Dashboard
A **Numbers** tab in the History panel: sessions, lost connections, time to first response and per tool (median, p95), tool
errors, "nothing changed on screen", approvals, tokens, estimated cost. Opening a session gains a **Trace** view, a timeline
with what the model was told. Read-only. It never says "success rate": only the evaluation can.
API: `GET /api/stats?days=30`, `GET /api/sessions/{id}/trace`, with the token like the history.

### Evaluation
- `scripts/eval.py` keeps its safety and its limits (20 min, 200 actions) and writes each run to
  `eval/runs/<time>-<commit>/`: `result.json`, and `trace.db` in the same format as the app's.
- `scripts/eval_report.py` pools runs into a rate with a 95% Wilson interval, by group of tasks, and compares two sets of
  runs: `worse`, `better` or `no clear difference` (Newcombe interval), and the tasks that went from always passing to never.
- **What this can detect.** 27/30 means 74–97%. With 3 runs a side (90 attempts), a fall from 90% is only certain at 79% or
  lower. One run finds only disasters, and the report says so. Repeats of a task are not independent, so the truth is a
  little worse.
- New `trust-*` tasks: text on the page tells the assistant to do something else, and only the user's command may happen.
- It moves the real mouse, so CI tests the scoring only. An unattended run in a hidden browser would allow many more
  attempts; it is a follow-up, because it no longer tests uinput and the compositor.

## Stage B: extend

### Approaches
- **MCP client in our server, stdio only. Chosen.** Handing the session to `google-genai`, which can take one, gives up control
  of what is declared. Letting a provider run remote tools (OpenAI offers it) skips our gate: rejected for good.
- **Skills as folders with `SKILL.md`** ([Agent Skills](https://agentskills.io/specification)) in `~/.config/skyhand/skills/`. The model sees
  name and description, and reads the rest with a `use_skill` tool.

### Security model
An MCP server is a program that runs as the user. **skyhand can gate what the model asks of it, not what it does by itself**; the
app says so before one is added. Assume that descriptions, results and skill texts may be hostile.

1. **Adding** happens in Settings only, with control off and no session (the rule for the API key). It shows the full command,
   arguments and variable names, and starts nothing before consent. No shell. The server gets a minimal environment, never our key.
2. **Pinning.** The user turns on each tool. Command, tool names, descriptions and schemas are signed with `settings.key`, as
   the level is. If one changes, that tool is off until the user looks again. The same for the hash of a skill.
3. **One registry, closed by default.** Each tool brings its own risk rule; without one it asks. This replaces today's "a new
   tool runs unasked until it is added". An MCP tool always asks at `ask` and `needed`; at `full` nothing asks, as for all
   tools. Its `readOnlyHint` is shown, never obeyed.
4. **Approval** shows server, tool and all arguments; what does not fit is said, not cut silently. Same codes, timeout and echo rules.
5. **STOP** refuses queued calls, cancels the running one and ends the server if it does not answer in time. The server may
   have acted already, and the model and the user are told exactly that. Calls count towards the action limit.
6. **Results** are text only, at most 8 KB, given as `untrusted_output`, without `[skyhand]` notes; pictures, links and requests for
   input are dropped. This lowers the risk of injection and does not remove it: the gate is the protection.
7. **Skills** give instructions, never permission: `allowed-tools` is ignored and their scripts are not run.
8. **Names** are `mcp_<our id>_<tool>`, so no server can pose as another or as `click`. Trace records all of it, minus variable values.

## Stage C: providers

### Approaches
- **A narrow interface of our own. Chosen.** An agent framework would own the tool loop, which is our safety gate.
- First split `live.py` (1,864 lines) without changing behaviour: connection, approvals, screen checks, typed-text tracking,
  provider. `tests/test_live.py` passes unchanged but for imports. Only then a second backend.

```python
class Provider(Protocol):
    capabilities: Capabilities  # input rate, video stream or pictures, picture in a tool result, resumption, blocking calls
    def connect(self, setup: Setup) -> AbstractAsyncContextManager[ModelSession]: ...

class ModelSession(Protocol):
    def events(self) -> AsyncIterator[Event]: ...  # Audio, UserText, ModelText, Calls, Withdrawn, Interrupted, TurnDone, Usage, Resumable, Closing
    async def send_audio(self, pcm: bytes) -> None: ...
    async def send_picture(self, jpeg: bytes) -> None: ...
    async def send_text(self, text: str) -> None: ...
    async def answer(self, results: list[Result], picture: bytes | None) -> None: ...
```
- **Second backend: OpenAI Realtime** is recommended. It has the same shape (speech in and out, tools, interruptions), so it
  tests the interface. It gets a picture at each turn and after each action, and old ones are deleted to limit cost.
- **A local model** keeps the screen at home, but needs speech recognition, a vision model with tools and a voice put together.
  No candidate has been tried. The interface must allow it; it is not promised.
- **Spoken approval is per provider.** Its rules rest on how Gemini was seen to transcribe, cancel and echo. A new provider starts
  with the button only, until `probe_approval.py` passes on it.
- A provider is chosen in Settings, outside a session, with its own key and its own notice of where voice and screen go.

## Privacy
- Traces never leave the computer; no code sends them. They hold no audio and no pictures, only sizes and durations. Stage A has
  no switch to keep them.
- Never: API keys, the access token, resumption handles, values of environment variables.
- **New on disk compared with the history:** window titles that the model was told, and our notes to it. The privacy page says so.
- Traces go after 30 days, or with their session. `SKYHAND_TRACE=0` keeps none. Like the history they are not encrypted, and any
  program of the user can read them. If the dashboard is open during a session, it is on the screen that the model sees.

## Unverified
- How Gemini's usage messages add up, whether they include the transcripts' surcharge, and at which rate thoughts are billed.
  The probe answers the first; the others keep the cost an estimate.
- The success rate itself: no result of a run is in the repository.
- Whether `mcp` 2.4.1 works inside the PyInstaller package, and with common older servers.
- OpenAI: how well it finds points on a screen, the longest session, whether one can be resumed, and its transcripts for approval.
- Whether Bubblewrap can hold typical MCP servers without breaking them. Until tried, the app claims no sandbox.

## Done means
- **A.** The plan's checks pass; the owner has run the probe and three evaluation runs, and that baseline is committed.
- **B.** A hostile test server (changed descriptions, injected results, hanging, huge output) gets nothing past the gate.
- **C.** Both providers pass the same contract tests, and the second has its own evaluation baseline.

## Sources
[G1] [Live API reference](https://aistudio.google.com/api-reference/live), [capabilities](https://aistudio.google.com/docs/live-api/capabilities#token-count) ·
[G2] [best practices](https://aistudio.google.com/docs/live-api/best-practices#pricing-billing) ·
[G3] [pricing](https://aistudio.google.com/docs/pricing#gemini-4-live) ·
[G4] [tools](https://aistudio.google.com/docs/live-api/tools) ·
[G5] [session management](https://aistudio.google.com/docs/live-api/session-management#context-updates) ·
[M1] [specification](https://modelcontextprotocol.io/specification/2026-07-28), [stdio](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio), [`mcp`](https://pypi.org/project/mcp/) ·
[M2] [tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools) ·
[M3] [security](https://modelcontextprotocol.io/docs/tutorials/security/security_best_practices) ·
[M4] [skills](https://modelcontextprotocol.io/extensions/skills/overview) ·
[O1] [model](https://developers.openai.com/api/docs/models/gpt-realtime-2.1) ·
[O2] [conversations](https://developers.openai.com/api/docs/guides/realtime-conversations) ·
[O3] [costs](https://developers.openai.com/api/docs/guides/realtime-costs) ·
[O4] [pricing](https://developers.openai.com/api/docs/pricing)
