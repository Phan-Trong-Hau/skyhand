# Frame streaming: implementation plan

**Spec:** docs/superpowers/specs/2026-12-27-frame-streaming-design.md (binding). Step one only: the video copy after an action stays.

**Constraints:** test first; no real input, screen capture or API calls in tests; capture rate, checks before clicks and keys, resolution, history and microphone unchanged.

## Task 1: `frames.same(old: bytes, new: bytes) -> bool`
True when no pixel differs by 8 or more. Tests: 7 is same, 8 is not, one pixel is enough.

## Task 2: gate frames in `live.py`
In `LiveBridge.frame()`, after the existing 1 s limit: send if nothing was sent on this link, the monitor differs, either overview is missing, not `same` as the last sent frame, a frame is forced, or `link.after` asks for one. Otherwise copy the new `after` to the last entry of `link.sent`, keeping its sending time, and count it skipped. Force (send the current frame at once) on the first input transcription of an utterance and on a typed message or `[skyhand]` note.
Tests: the list in the spec's "Tests".

## Task 3: counts and words
`trace.py`: skipped frames beside sent ones in each turn's record; `stats.py` if it sums frames. AGENTS.md, docs (every language the site has, where they say how often pictures are sent), CHANGELOG `## [Unreleased]`.

## Review focus
- A check that relies on `seen.after` or on a frame having been sent refuses for ever on a still screen.
- The model answers about an outdated screen (change below the threshold, or speech detected late).
- A forced frame arrives after the model's turn has begun, so `turn_goes_on` does not count it.
- A skipped frame confirms an entry from before a change that was never sent.
- After reconnect or monitor switch nothing is sent.
