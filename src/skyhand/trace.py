"""Collects what happens in a live session, as records for the history.

It must never change, delay or break the session: whatever fails in here ends the
tracing, and is logged by its type only. No audio and no picture is kept, only sizes.
"""

import functools
import logging
import time
from collections.abc import Callable, Iterable
from dataclasses import dataclass

log = logging.getLogger(__name__)

_IN_BYTES_PER_MS = 32  # the microphone: 16 kHz, 16 bit, mono
_OUT_BYTES_PER_MS = 48  # the model: 24 kHz, 16 bit, mono


@dataclass
class _Turn:
    n: int
    first_ms: int | None
    out_bytes: int = 0


@dataclass
class _Call:
    """One call and the times of its steps."""

    id: str | None
    turn: int
    name: str
    args: object
    arrived: float
    risky: bool | None = None  # None: it never started
    approval: str | None = None
    started: float | None = None
    asked: float | None = None
    answered: float | None = None
    sent: float | None = None
    seen: float | None = None
    result: object = None
    told: object = None
    picture_bytes: int = 0
    withdrawn: bool = False


def _guarded(method):
    @functools.wraps(method)
    def run(self, *args, **kwargs) -> None:
        if self._sink is None:
            return
        try:
            method(self, *args, **kwargs)
        except Exception as exc:  # noqa: BLE001 - the message may hold what was said
            log.warning("tracing ended: %s", type(exc).__name__)
            self._sink = None
            self._reset()

    return run


class Tracer:
    """Told of each event by the bridge; writes a record once a turn or a call is over.

    Marks for a call that is not open are ignored, so every call gives one record.
    """

    def __init__(self, sink: Callable[[str, dict], None] | None, clock=time.monotonic):
        self._sink = sink
        self._clock = clock
        self._turns = 0  # begun in this session, over all its connections
        self._connecting_since = 0.0
        self._reset()

    def _reset(self) -> None:
        self._turn: _Turn | None = None
        self._calls: dict[str | None, _Call] = {}  # those not over yet
        self._repeats: dict[str | None, str | None] = {}  # new id -> the open call's
        self._input_ended: float | None = None  # and the model has not answered since
        # Sent since the last turn ended.
        self._in_bytes = self._frames = self._frame_bytes = self._frames_skipped = 0

    @property
    def on(self) -> bool:
        return self._sink is not None

    # --- the connection

    @_guarded
    def connect(
        self,
        *,
        provider: str,
        model: str,
        app: str,
        level: str,
        language: str,
        resumed: bool,
        instruction: str,
        tools: list,
    ) -> None:
        self._connecting_since = self._clock()
        self._write(
            "connect",
            provider=provider,
            model=model,
            app=app,
            level=level,
            language=language,
            resumed=bool(resumed),  # never the handle, which opens the session
            instruction=instruction,
            tools=tools,
        )

    @_guarded
    def connected(self) -> None:
        self._write("connected", ms=_ms(self._connecting_since, self._clock()))

    @_guarded
    def dropped(self) -> None:
        """The connection is gone, for whatever reason: so is all that was open."""
        for id in list(self._calls):
            self._end_call(id)
        self._end_turn("lost")
        self._reset()

    @_guarded
    def lost(self, detail: str, fatal: bool) -> None:
        self._write("lost", detail=detail, fatal=fatal)

    # --- what goes to the model

    @_guarded
    def audio_in(self, pcm: bytes) -> None:
        self._in_bytes += len(pcm)

    @_guarded
    def frame(self, jpeg: bytes) -> None:
        self._frames += 1
        self._frame_bytes += len(jpeg)

    @_guarded
    def frame_skipped(self) -> None:
        """One that was due, but shows nothing that the last one sent does not."""
        self._frames_skipped += 1

    @_guarded
    def input_ended(self, ago: float = 0.0) -> None:
        """The user has finished speaking or sent a message, that many seconds ago."""
        self._input_ended = self._clock() - ago

    @_guarded
    def note(self, text: str) -> None:
        """A [skyhand] message, which the model answers like one of the user's."""
        self._input_ended = self._clock()
        self._write("note", text=text)

    # --- turns of the model

    @_guarded
    def audio_out(self, pcm: bytes) -> None:
        self._begin_turn()
        self._turn.out_bytes += len(pcm)

    @_guarded
    def turn_complete(self) -> None:
        self._end_turn("complete")

    @_guarded
    def interrupted(self, spare_running: bool = False) -> None:
        """The user spoke: the turn is over, and calls are dropped but for a spared one."""
        self._end_turn("interrupted")
        self._withdraw(
            [id for id, call in self._calls.items() if call.started is None or not spare_running]
        )

    @_guarded
    def usage(self, counts: dict) -> None:
        """As usage.from_gemini read them. They may come just after their turn."""
        if counts:
            self._write("usage", turn=self._turns, **counts)

    # --- calls, in the order of their steps

    @_guarded
    def call_arrived(self, id: str | None, name: str, args: dict | None) -> None:
        self._begin_turn()
        self._end_call(id)  # should the API ever use an id twice
        self._calls[id] = _Call(id, self._turns, name, _plain(args or {}), self._clock())

    @_guarded
    def call_repeated(self, id: str | None, running: str | None) -> None:
        """The model asks again, under a new id, for a call it has withdrawn."""
        if self._open(running):
            self._repeats[id] = running

    @_guarded
    def call_started(self, id: str | None, risky: bool) -> None:
        if call := self._open(id):
            call.started, call.risky = self._clock(), risky

    @_guarded
    def asked(self, id: str | None) -> None:
        if call := self._open(id):
            call.asked = self._clock()

    @_guarded
    def answered(self, id: str | None, approval: str | None) -> None:
        """approval: "voice", "button", or None for a refusal of any kind."""
        if call := self._open(id):
            call.answered, call.approval = self._clock(), approval or "refused"

    @_guarded
    def input_sent(self, id: str | None) -> None:
        if call := self._open(id):
            call.sent = self._clock()

    @_guarded
    def seen(self, id: str | None) -> None:
        """The picture after the action has come, or the wait for it is over."""
        if call := self._open(id):
            call.seen = self._clock()

    @_guarded
    def call_result(self, id: str | None, result: dict) -> None:
        if call := self._open(id):
            call.result = _plain(result)

    @_guarded
    def told(self, id: str | None, response: dict, picture: bytes = b"") -> None:
        """What the model got as the answer."""
        if call := self._open(id):
            call.told, call.picture_bytes = _plain(response), len(picture)

    @_guarded
    def withdrawn(self, ids: Iterable[str | None]) -> None:
        self._withdraw(ids)

    @_guarded
    def call_ended(self, id: str | None) -> None:
        self._end_call(id)

    # ---

    def _begin_turn(self) -> None:
        if self._turn:
            return
        self._turns += 1
        asked, self._input_ended = self._input_ended, None
        self._turn = _Turn(self._turns, _ms(asked, self._clock()))

    def _end_turn(self, end: str) -> None:
        turn, self._turn = self._turn, None
        if not turn:
            return
        in_bytes, frames, frame_bytes = self._in_bytes, self._frames, self._frame_bytes
        skipped = self._frames_skipped
        self._in_bytes = self._frames = self._frame_bytes = self._frames_skipped = 0
        self._write(
            "turn",
            n=turn.n,
            first_ms=turn.first_ms,
            audio_in_ms=round(in_bytes / _IN_BYTES_PER_MS),
            audio_out_ms=round(turn.out_bytes / _OUT_BYTES_PER_MS),
            frames=frames,
            frame_bytes=frame_bytes,
            frames_skipped=skipped,
            end=end,
        )

    def _open(self, id: str | None) -> _Call | None:
        return self._calls.get(self._repeats.get(id, id))

    def _withdraw(self, ids: Iterable[str | None]) -> None:
        for id in ids:
            if call := self._open(id):
                call.withdrawn = True
                if call.started is None:  # it will never run
                    self._end_call(call.id)

    def _end_call(self, id: str | None) -> None:
        call = self._calls.pop(id, None)
        if not call:
            return
        self._repeats = {new: old for new, old in self._repeats.items() if old != id}
        now = self._clock()
        approval_ms = None
        if call.asked is not None:
            approval_ms = _ms(call.asked, now if call.answered is None else call.answered)
        act_ms = _ms(call.started, call.sent)
        self._write(
            "call",
            id=call.id,
            turn=call.turn,
            name=call.name,
            args=call.args,
            risky=call.risky,
            approval=call.approval,
            wait_ms=_ms(call.arrived, call.started),
            approval_ms=approval_ms,
            act_ms=None if act_ms is None else act_ms - (approval_ms or 0),
            look_ms=_ms(call.sent, call.seen),
            total_ms=_ms(call.arrived, now),
            result=call.result,
            told=call.told,
            picture_bytes=call.picture_bytes,
            withdrawn=call.withdrawn,
        )

    def _write(self, kind: str, **data) -> None:
        self._sink(kind, _plain(data))


def _ms(start: float | None, end: float | None) -> int | None:
    return None if start is None or end is None else round((end - start) * 1000)


def _plain(value):
    """A copy that JSON can hold: of bytes only the length, of other objects the type."""
    if value is None or isinstance(value, (str, int, float)):
        return value
    if isinstance(value, (bytes, bytearray, memoryview)):
        return len(value)
    if isinstance(value, dict):
        return {
            key if isinstance(key, str) else str(_plain(key)): _plain(item)
            for key, item in value.items()
        }
    if isinstance(value, (list, tuple)):
        return [_plain(item) for item in value]
    return f"<{type(value).__name__}>"
