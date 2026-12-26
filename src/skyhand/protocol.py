"""The JSON events sent to the browser."""

import base64


def transcript(who: str, text: str, typed: bool = False) -> dict:
    """A piece of speech, not the whole line; who is "user" or "model".

    A message the user typed has "typed": true as well, and is a whole line.
    """
    event = {"type": "transcript", "who": who, "text": text}
    return {**event, "typed": True} if typed else event


def turn_complete() -> dict:
    return {"type": "turn_complete"}


def interrupted() -> dict:
    return {"type": "interrupted"}


def action(call_id: str, name: str, args: dict, result: dict) -> dict:
    return {"type": "action", "id": call_id, "name": name, "args": args, "result": result}


def acting(value: bool) -> dict:
    """An action begins, sent before any of its input, or has ended.

    In between, and a little longer, the page takes nothing that is typed in it.
    """
    return {"type": "acting", "value": value}


def confirm_request(
    call_id: str,
    name: str,
    args: dict,
    code: str,
    voice: bool,
    typed: list[str] | None = None,
    typed_before: list[str] | None = None,
    typed_edited: bool = False,
    frame: int | None = None,
    jpeg: bytes | None = None,
) -> dict:
    """Ask the user to approve a risky call, showing exactly what it would do.

    code is the number a spoken approval must end with ("allow 5"); voice is
    False once only the button can approve; see also confirm_voice. typed, left
    out if empty, is what the model has typed since its last Enter, and typed_before
    the end of what it typed before that: Enter may have gone to another window.
    typed_edited says that it has pressed keys that may have changed them, or may
    have put other text there. frame,
    for a click or drag, is the number of the page's frame that shows the target,
    counted from 1 on each connection; jpeg is that picture itself, sent in base64
    when the server takes them. The click goes ahead only if the screen still looks
    the same around the target.
    """
    event = {
        "type": "confirm_request",
        "id": call_id,
        "name": name,
        "args": args,
        "code": code,
        "voice": voice,
    }
    if typed:
        event["typed"] = typed
    if typed_before:
        event["typed_before"] = typed_before
    if typed_edited:
        event["typed_edited"] = True
    if frame:
        event["frame"] = frame
    if jpeg:
        event["jpeg"] = base64.b64encode(jpeg).decode()
    return event


def confirm_voice(call_id: str, state: str) -> dict:
    """What became of voice approval for the open request.

    state is "off" once only the button can approve it, or "repeat" when the
    phrase was heard but ignored because the model was audible.
    """
    return {"type": "confirm_voice", "id": call_id, "state": state}


def confirm_closed(call_id: str, allowed: bool) -> dict:
    return {"type": "confirm_closed", "id": call_id, "allowed": allowed}


def confirm_done(call_id: str) -> dict:
    """The wait after the button is over: the page takes its sheet away, as it may cover the target."""
    return {"type": "confirm_done", "id": call_id}


def status(state: str, detail: str = "") -> dict:
    """state is "connecting", "connected", "reconnecting" or "error"."""
    return {"type": "status", "state": state, "detail": detail}


def armed(value: bool, by: str = "") -> dict:
    """Whether control is on. by, for the history, is "idle", "suspend" or "lock" if a session that
    ends by itself has turned it off, "monitor" if a monitor came or went; left out if a stop word did.
    """
    event = {"type": "armed", "value": value}
    return {**event, "by": by} if by else event


def session_ended(reason: str, minutes: int) -> dict:
    """The session is over by itself, and nothing more is sent to the model.

    reason is "idle" (for so many minutes the user has said and typed nothing, and nothing was
    done), "suspend" (the computer was asleep) or "lock" (the screen was locked, or
    it could no longer be told whether it was).
    """
    return {"type": "session_ended", "reason": reason, "minutes": minutes}


def mic_answer(on: bool, allowed: bool) -> dict:
    """Whether the page may turn the microphone on or off, as it asked.

    Not during an action or just after: the model may have pressed the switch.
    """
    return {"type": "mic_answer", "on": on, "allowed": allowed}


def speaker_answer(on: bool, allowed: bool) -> dict:
    """The same for the page's speaker: muted by the model, the user would not hear it."""
    return {"type": "speaker_answer", "on": on, "allowed": allowed}


def level(value: str) -> dict:
    """The permission level that now holds, one of safety.LEVELS; sent when it changes."""
    return {"type": "level", "level": value}


def text_refused(reason: str) -> dict:
    """A typed message was not taken as the user's.

    reason is "busy" (an action is running or just ran, or there is no
    connection to the model) or "echo" (it repeats what the model typed, or
    poses as one of our own notes to the model).
    """
    return {"type": "text_refused", "reason": reason}


def warning(code: str) -> dict:
    """Something went wrong that does not stop the session.

    code is "history": this session is no longer being saved; "windows": the desktop does
    not say which window is active, so no keys are sent; "lock": it will not be noticed if
    the screen is locked, so that does not end the session; or "monitors": one was plugged in or
    out, or they were arranged anew, so control is off.
    """
    return {"type": "warning", "code": code}


def stop_button(shown: bool) -> dict:
    """Whether the STOP button is on the screen; sent once it cannot be shown, and when it can again."""
    return {"type": "stop_button", "shown": shown}


def screen(watching: bool, many: bool) -> dict:
    """Whether the server gets pictures of the screen, for a page that leaves that to it.

    many: there is more than one output and it is not known how they lie, so control stays off.
    """
    return {"type": "screen", "watching": watching, "many": many}
