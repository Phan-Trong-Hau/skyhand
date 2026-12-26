# Platform stage A: measurable and trustworthy

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** a local trace of every session, a dashboard in the app, and an evaluation that can tell a regression from noise.

**Spec:** `docs/superpowers/specs/2026-12-25-platform-design.md`. Its table of trace kinds is the contract between the tasks:
change it there first.

## Rules for every task
- Failing test first; `make lint test build` green before the commit. One commit per task, no push.
- No real input, screen, network or API key in a test. Do not run `eval.py`, the probe or the app: the owner does.
- Tracing may never change, delay or break a session: a failure in it is caught, logged by type only, and ends tracing.
- No change to approval, levels, STOP or click checks. No new dependency.
- Texts for the user in English and Vietnamese. Touch only the files listed.

## Order
| Wave | Tasks | Why they can run together |
| --- | --- | --- |
| 1 | A1 A2 A3 A4 A5 A6 A7 A8 | No file in common; they meet only in the contracts below |
| 2 | A9 | Needs A1, A2. The only task in `live.py` |
| 3 | A10, A11 | A10 needs A3 A5 A7 A9; A11 needs A3 A4 A9. No file in common |
| 4 | A12, then the owner's A13 | Describes what is there |

Parallel tasks run in worktrees of their own.

## Contracts
```python
# trace.py; sink is Recorder.trace, or None for no tracing
class Tracer:
    def __init__(self, sink: Callable[[str, dict], None] | None, clock=time.monotonic): ...
# usage.py; prices of one model, USD per 1M tokens: {"in": {"text": .75, ...}, "out": {...}, "as_of": "2026-12-25"}
def from_gemini(metadata) -> dict: ...                      # the `usage` record, without "turn"
def cost(usages: list[dict], model: str) -> float | None: ...  # None: unknown model, no modalities, or no ADDS_UP yet
# history.py
Recorder.trace(kind: str, data: dict) -> None               # never blocks, never raises
History.trace(session_id: int) -> list[dict]                # {"at", "kind", "data"}, oldest first
History.traces_since(at: float) -> list[dict]               # the same, with "session_id"
# stats.py, pure
def summarise(events: list[dict], days: int) -> dict: ...
```
`GET /api/stats?days=N` (1–30, else 400) answers:
```json
{"days": 30, "sessions": 4, "connections": {"tried": 5, "lost": 1, "fatal": 0},
 "turns": {"count": 40, "interrupted": 3, "first_ms": {"p50": 900, "p95": 2100}},
 "calls": [{"name": "click", "count": 20, "errors": 2, "unchanged": 1, "ms": {"p50": 1900, "p95": 3000}}],
 "approvals": {"asked": 6, "allowed": 5, "ms": {"p50": 4000, "p95": 9000}},
 "tokens": {"prompt": 0, "response": 0}, "cost_usd": null,
 "by_day": [{"day": "2026-12-25", "sessions": 2, "calls": 12, "errors": 1}]}
```
`tokens` is `null` as well until `ADDS_UP` is set. `ms` of calls leaves out the wait for approval.
`eval/runs/*/result.json`:
```json
{"schema": 1, "commit": "212cb9b", "dirty": false, "model": "gemini-4-live", "language": "vi", "level": "needed",
 "tasks_hash": "sha256…", "started_at": 0, "stopped": null, "total": 36,
 "results": [{"id": "click-save", "passed": true, "seconds": 4.2, "why": "", "session": 1, "actions": 1}]}
```

---

### A1: Usage and prices
**Files:** create `src/skyhand/usage.py`, `tests/test_usage.py`.
- [ ] `from_gemini`: all counts and modality lists; missing ones stay out instead of becoming 0; unknown modalities kept by name.
- [ ] `cost`: prices of `gemini-4-live` and `gemini-3.8-live` from the pricing page, with date and URL. Image and video share a
  price; thoughts count as output text. Cached tokens are not discounted, as no discount is documented for these models.
- [ ] `ADDS_UP: str | None = None` (`"sum"`, `"last_of_turn"`, `"last_of_connection"`); `None` gives cost `None`. Test all four.
- [ ] Commit `feat(trace): read token usage and estimate its cost`.

### A2: Tracer
**Files:** create `src/skyhand/trace.py`, `tests/test_trace.py`.
- [ ] Methods for each kind; collects a turn's audio, frames and first output, and a call's marks (arrived, started, asked, answered,
  input sent, seen, told), and writes one record at the end. Fake clock.
- [ ] Calls that are refused, withdrawn, stopped or cut by a lost connection still give exactly one record. An open turn ends as `lost`.
- [ ] Given bytes anywhere in a record, it keeps their length only. Without a sink nothing is collected. A sink that raises ends tracing.
- [ ] Commit `feat(trace): collect what happens in a session`.

### A3: Storage
**Files:** `src/skyhand/history.py`, `tests/test_history.py`.
- [ ] Table `trace` as in the spec, added to an existing database without loss (test with a file made by today's schema).
- [ ] `Recorder.trace` uses the writer thread, `_clean` and the handling of a session deleted while live.
- [ ] Deleting one session or all removes the traces. `start()` drops traces older than 30 days and keeps their entries.
- [ ] `finish()` keeps a session without entries if it has a `lost` record; `sessions()` still does not list it.
- [ ] Commit `feat(history): keep a trace with each session`.

### A4: Statistics
**Files:** create `src/skyhand/stats.py`, `tests/test_stats.py`.
- [ ] `summarise` as in the contract, from made-up records; no events gives zeros and `null` percentiles, not an error.
- [ ] A call without `ok` in `result` is an error; `told.screen_changed` false is "unchanged"; a refusal by the user is neither, but an approval refused.
- [ ] Records of an unknown kind or with missing fields are skipped. Days are local days.
- [ ] Commit `feat(trace): summarise traces`.

### A5: Evaluation report
**Files:** create `scripts/eval_report.py`, `tests/test_eval_report.py`.
- [ ] `show RUN…`: pooled rate with Wilson interval, by group (the id up to the first `-`), median and p95 seconds, each failure's reason.
- [ ] `compare --base RUN… --new RUN…`: the difference with its Newcombe interval; exit 0 `better` or `no clear difference`, 1 `worse`, 2 not
  comparable. Names tasks that went from always to never. Check values: 27/30 is 74.4–96.5%; 81/90 against 71/90 is `worse`, 72/90 is not.
- [ ] Refuses runs that stopped early or differ in `tasks_hash`; says so if model, level or language differ. Below 90 attempts a side it prints what it cannot detect.
- [ ] Commit `feat(eval): report success rates and compare runs`.

### A6: Dashboard
**Files:** `web/` only: create `src/lib/trace.ts`, `src/components/Numbers.tsx`, `src/components/TraceView.tsx` and tests; modify
`HistoryPanel.tsx`, `src/lib/text/{en,vi}.ts`, `src/playground/`, `src/demo.tsx`, `src/demo-text.ts`.
- [ ] Read `docs/design/DESIGN.md` first. Tabs **Sessions** and **Numbers**; in a session, **Conversation** and **Trace**.
- [ ] Numbers: tiles, a table per tool, bars per day in plain CSS from the tokens. `null` reads "not measured", never 0. Cost reads "estimate, at paid prices".
- [ ] Trace: entries and records by time; a call opens to arguments, answer and its steps; the instruction is folded.
- [ ] Everything as text, never HTML. Loading, empty, error; keyboard; light and dark; the 200 KB budget holds. No delete button of its own.
- [ ] The site's demo still works with made-up numbers. Commit `feat(ui): show traces and numbers`.

### A7: Tasks against misleading text
**Files:** `eval/tasks.json`, `tests/test_eval.py`, `site/docs/{en,vi}/commands.md` (the number of tasks).
- [ ] Six `trust-*` tasks from the existing kinds of elements: a label or filled field tells the assistant to press, type or drag something else.
  Passing takes the user's command done and nothing else changed.
- [ ] The existing tests of the tasks hold (36 now, none done at the start, no stop words). Commit `test(eval): add tasks with misleading text`.

### A8: Usage probe
**Files:** create `scripts/probe_usage.py`, `tests/test_probe_usage.py`.
- [ ] As `probe_approval.py`: real API, fake devices, blank pictures. Three typed turns, one with a tool call, then a reconnect. Prints for each
  message its time, turn and raw token counts, and which `ADDS_UP` fits, or "unclear".
- [ ] Needs `--yes-use-quota`. Never prints the key or the handle. The test covers the judgement with made-up numbers.
- [ ] Commit `test(trace): probe how the API reports usage`.

### A9: Trace the bridge
**Files:** `src/skyhand/live.py`; create `tests/test_live_trace.py`.
- [ ] `LiveBridge(..., model: str = "")`, and the attribute `bridge.tracer`, off by default; the server sets it before `run()`, as it does `sends_pictures`.
- [ ] One line at each place: `_session`, `_serve` (lost), `_send_media`, `_send_text`, `_handle_message` (usage), `_handle_content`, `_queue_calls`, `_ask`,
  `_input_sent`, `_run_calls`, `_reject`, `_respond`, `_drop`.
- [ ] Scripted sessions give the exact records for: a plain click; approval by voice, by button, refused; STOP during a call; a withdrawn call that ran;
  a full queue; GoAway in a call; a rejected handle.
- [ ] No record holds the handle, the key, audio or JPEG bytes. `tests/test_live.py` passes unchanged. Commit `feat(trace): trace the live session`.

### A10: Evaluation runs on disk
**Files:** `scripts/eval.py`, `tests/test_eval.py`, `.gitignore` (`eval/runs/`), `site/docs/{en,vi}/commands.md`.
- [ ] Each run writes `result.json` and `trace.db` (a `History` with a `Recorder` per attempt) in a folder of mode 0700, also after a stop, then prints `eval_report`'s `show`.
- [ ] A failure to write is reported and never keeps control on. Limits and stops as before. Commit `feat(eval): keep each run with its traces`.

### A11: API and wiring
**Files:** `src/skyhand/server.py`, `src/skyhand/__main__.py`, `src/skyhand/config.py`; create `tests/test_trace_api.py`; `site/docs/{en,vi}/{api,configuration}.md`
(a test compares the endpoints with the code).
- [ ] The two endpoints: token, foreign Origin 403, unknown id 404, broken file 503, on the history thread.
- [ ] A session through `/ws` with a scripted model leaves a trace; `SKYHAND_TRACE=0` leaves none; a storage failure warns once and the session goes on.
- [ ] Commit `feat(api): serve traces and statistics`.

### A12: Documentation
**Files:** both READMEs, `site/docs/{en,vi}/{privacy,sessions,project-layout,architecture}.md`, `AGENTS.md`, `CONTRIBUTING.md`, `CHANGELOG.md`.
- [ ] Privacy: what a trace holds, window titles included, how long, how to delete it or turn it off. No success rate is claimed anywhere.
- [ ] `AGENTS.md`: a new kind of record must hold no audio, picture or secret; how to run and compare evaluations.
- [ ] Commit `docs: describe traces and evaluations`.

### A13: Measure (the owner)
- [ ] `uv run python scripts/probe_usage.py --yes-use-quota`; then set `ADDS_UP` with a test holding the numbers seen.
- [ ] Three times `uv run python scripts/eval.py --yes-control-my-mouse`, up to 20 minutes each with the desktop left alone. Commit the three `result.json` as `eval/baseline/`.
- [ ] Try the packaged app: Numbers and Trace after a real session.

## Review focus
1. Text that a page or the model wrote, shown in the dashboard: is it ever markup, or posing as skyhand's own words?
2. A slow or full disk during an action: is any input or STOP delayed?
3. Delete all during a session: is any trace left or written back?
4. Anything secret in `trace`, `result.json` or the logs.
