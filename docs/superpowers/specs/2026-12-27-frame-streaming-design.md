# Frame streaming: send only what the model needs

Status: approved 2026-12-27.

## Intent

Screen pictures fill much of the model's context, and the Live API charges the whole context again on every turn. Today a frame goes out about once a second whether or not anything changed (395 frames in one 414-second session).

**Goal:** send fewer pictures with no loss the user can notice.

**Not allowed** (each would change what the user experiences):
- lower picture resolution (on made-up screens, later clicks hit 2 of 24 at the default and 15 of 24 at high);
- a limit on the conversation history (the model would forget sooner);
- on-demand screenshots instead of a stream (the model would no longer watch the screen);
- gating or trimming the microphone.

## Approaches

| | Approach | Verdict |
|---|---|---|
| A | Whole frames, only when they tell the model something new | **Chosen** |
| B | A, plus a history limit | Rejected: the model forgets sooner |
| C | Crops of the changed area | Rejected: the documented price of a video frame is fixed per resolution setting, and the model would have to piece the screen together |

## Design

Only the upload to the model changes. Capture stays as fast as it is, and every check before a click or a key keeps reading the newest captured frame.

### Which frames are sent

The bridge keeps the last frame it sent on the current connection. A captured frame, still at most one a second, is sent if any of these holds:

1. **Nothing sent yet** on this connection (new session, reconnect).
2. **Another monitor** than that of the last sent frame.
3. **Changed:** at least one pixel of the 384×216 grey overview differs by 8 or more from the last sent frame. No overview on either side counts as changed. Unchanged screens measured 0 differing pixels; a blinking text cursor will still send, which costs tokens and loses nothing.
4. **The user begins to speak or sends a message:** the current frame goes out, changed or not. "Begins" is the first piece of the input transcription of an utterance. This covers any change too small for rule 3.

There is no timed heartbeat: rule 4 gives the model a current picture whenever it is asked something.

The comparison is always with the last **sent** frame, not the last captured one, so a slow fade cannot creep past the threshold.

### A skipped frame still confirms the old one

Some checks ask whether what the model has seen is newer than an event (`seen.after`, for example keys after Skyhand's window left). A skipped frame equals the sent one, so its capture time is copied to the last entry of `link.sent`. Without this, keys could be refused for ever on a screen that does not change.

"Equals" for this copy means no differing pixel at all under rule 3. The entry's sending time stays: it says when the model got the picture.

### The picture after an action (second step, only if measured safe)

After an action the same picture goes out twice: as a video frame and inside the tool response. The code notes that within a turn the model looks only at the response. The second step stops the video copy, and pauses video while the model's turn runs, resuming with the current frame when the turn ends or is interrupted.

This rests on the model's behaviour, so it ships only if a probe shows no loss in clicking or in answers about the screen. The first step does not depend on it.

### The second look

Already done on `feat/icon-clicks`: no look for large labelled controls. Sending only the close-up stays off unless measured equal in accuracy.

## Measuring

Each turn's record counts the frames sent and the frames skipped, next to the prompt tokens the API reports. Numbers only; no picture or content is added. A skipped frame is one that would have been sent before, so no separate run without the change is needed.

The share of unchanged frames is unknown today, so no saving is promised. A moving screen (video, animation) saves nothing.

## Where

| File | Change |
|---|---|
| `src/skyhand/frames.py` | `same(old: bytes, new: bytes) -> bool`: no pixel differs by 8 or more |
| `src/skyhand/live.py` | the decision in `frame()`; confirm `link.sent` when skipping; force on utterance and message; a forced frame after an action stays as now |
| `src/skyhand/trace.py`, `stats.py` | count skipped frames |
| `AGENTS.md`, `docs`, `CHANGELOG.md` | say that only changed pictures are sent |

## Tests

- An unchanged screen sends one frame, then none.
- One changed pixel by 8 sends; by 7 does not.
- A slow change in steps below 8 is sent once it adds up.
- A new connection and another monitor send although the pixels are equal.
- Speech and a typed message send the current frame.
- Keys after Skyhand's window left are allowed on an unchanged screen.
- A click approval and a covered-target refusal behave as before with skipped frames.
- After an action the result picture arrives, changed or not.

## Left to the builder

Names, and how the "force" flag is held on the connection.
