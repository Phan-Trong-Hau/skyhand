"""Which pictures of the screen go to the model, and that a skipped one breaks no check."""

import asyncio

import pytest
from fakes import FakeMonitors
from google.genai import types
from test_live import (
    GOAWAY,
    SENT,
    FakeSession,
    answer,
    bench,  # noqa: F401 - a fixture
    button_presses,
    calls,
    click,
    content,
    heard,
    move,
    screen,
    show_screen,
    until,
)

from skyhand import live
from skyhand.frames import SIZE
from skyhand.trace import Tracer


def grey(value=100, **pixels):
    """A plain overview, but for the first pixel."""
    return bytes([pixels.get("first", value)]) + bytes([value]) * (SIZE - 1)


def videos(session):
    return [video.data for video in session.video]


async def later(b, name, pixels, seconds=1.1):
    b.now += seconds
    await show_screen(b, name, pixels)


@pytest.fixture
async def seen(bench):  # noqa: F811
    """A session whose model has been sent "first", with nothing on it."""
    session = FakeSession()
    b = bench(session, blind=False)
    b.records = []
    b.bridge.tracer = Tracer(lambda kind, data: b.records.append((kind, data)), lambda: b.now)
    await b.start()
    await show_screen(b, b"first", grey())
    assert videos(session) == [b"first"]
    send = session.send_realtime_input

    async def takes_time(**media):
        await send(**media)
        if "video" in media:
            b.now += 0.02

    session.send_realtime_input = takes_time
    return b, session


async def test_an_unchanged_screen_is_sent_once(seen):
    b, session = seen
    for _ in range(5):
        await later(b, b"same", grey())
    assert videos(session) == [b"first"]


@pytest.mark.parametrize("value,sent", [(107, False), (108, True)])
async def test_one_changed_pixel_is_sent(seen, value, sent):
    b, session = seen
    await later(b, b"next", grey(first=value))
    assert videos(session) == [b"first", b"next"][: 1 + sent]


async def test_a_slow_change_is_sent_once_it_adds_up(seen):
    b, session = seen
    for value in (103, 106, 109, 112):
        await later(b, str(value).encode(), grey(value))
    assert videos(session) == [b"first", b"109"]


async def test_a_picture_that_cannot_be_compared_is_sent(seen):
    b, session = seen
    b.now += 1.1
    await b.bridge.frame(b"no copy")
    await asyncio.sleep(0.001)
    await later(b, b"copy", grey())
    await later(b, b"same", grey())
    assert videos(session) == [b"first", b"no copy", b"copy"]


async def test_it_is_compared_with_what_was_sent_not_with_what_was_on_its_way(seen):
    """The screen changes and changes back while a slow send is under way."""
    b, session = seen
    session.send_gate = asyncio.Event()
    await later(b, b"menu", grey(200))
    await later(b, b"closed", grey())
    session.send_gate.set()
    await until(lambda: len(session.video) == 3)
    assert videos(session) == [b"first", b"menu", b"closed"]


async def test_what_failed_to_go_out_is_not_taken_for_sent(seen):
    b, session = seen
    session.send_error = RuntimeError("gone")
    await later(b, b"lost", grey(200))
    session.send_error = None
    await later(b, b"again", grey(200))
    assert videos(session) == [b"first", b"again"]


async def test_a_new_connection_gets_the_screen_though_it_is_the_same(bench):  # noqa: F811
    first, second = FakeSession(), FakeSession()
    b = bench(first, second)
    await b.start()
    await show_screen(b, b"one", grey())
    first.say(GOAWAY)
    await until(lambda: b.states().count("connected") == 2)
    await later(b, b"two", grey())
    await later(b, b"three", grey())
    assert videos(second) == [b"two"]


async def test_another_monitor_is_sent_though_it_looks_the_same(bench, rig):  # noqa: F811
    rig.monitors = rig.desktop.monitors = FakeMonitors(rig.wheel)
    session = FakeSession()
    b = bench(session)
    b.bridge.sends_pictures = True
    await b.start()
    for on in ("HDMI-A-1", "HDMI-A-1", "eDP-1", "eDP-1"):
        rig.monitors.on = on
        shown = await b.bridge.which_screen()
        b.bridge.overview(grey())
        await b.bridge.frame(shown.encode(), b.now, shown)
        await asyncio.sleep(0.001)
        b.now += 1.1
    assert videos(session) == [b"HDMI-A-1", b"eDP-1"]


# --- the user asks something


async def test_speech_sends_the_current_picture_once_an_utterance(seen):
    b, session = seen
    await later(b, b"now", grey(103), 0.5)  # too soon and too alike to go out by itself
    session.say(heard("what "), heard("is this"))
    await until(lambda: len(session.video) == 2)
    await asyncio.sleep(0.001)
    assert videos(session) == [b"first", b"now"]
    b.quiet.set()  # a pause
    await until(lambda: not b.bridge._phrase)
    session.say(heard("and that"))
    await until(lambda: len(session.video) == 3)


async def test_a_message_sends_the_current_picture_before_it(seen):
    b, session = seen
    await later(b, b"now", grey(103), 0.5)
    session.send_gate = asyncio.Event()
    order = []
    send = session.send_realtime_input

    async def noted(**media):
        await send(**media)
        order.extend(media)

    session.send_realtime_input = noted
    await b.bridge.text("what is this")
    await asyncio.sleep(0.001)
    assert not session.texts
    session.send_gate.set()
    await until(lambda: session.texts)
    assert order == ["video", "text"] and videos(session) == [b"first", b"now"]


async def test_a_message_does_not_wait_for_ever_for_the_picture(seen, monkeypatch):
    b, session = seen
    monkeypatch.setattr(live, "_TEXT_WAIT", 0.01)
    send = session.send_realtime_input

    async def stuck(**media):
        await (asyncio.Event().wait() if "video" in media else send(**media))

    session.send_realtime_input = stuck
    await b.bridge.text("one")
    await until(lambda: session.texts)


async def test_a_message_waits_until_the_first_picture_has_had_time_to_arrive(seen):
    b, session = seen
    b.now += 0.1  # the first picture of the connection went just before this
    waited = []
    sleep = b.bridge._sleep

    async def noted(seconds):
        waited.append((seconds, list(session.texts)))
        await sleep(seconds)

    b.bridge._sleep = noted
    await b.bridge.text("click save")
    await until(lambda: session.texts)
    # 0.75 s from that picture, less the 0.1 above and the 0.02 that sending it again takes
    assert (pytest.approx(live._FIRST_PICTURE - 0.12), []) in waited


async def test_a_later_message_does_not_wait_for_the_first_picture(seen):
    b, session = seen
    await later(b, b"now", grey(200), live._FIRST_PICTURE)
    waited = []
    sleep = b.bridge._sleep

    async def noted(seconds):
        waited.append(seconds)
        await sleep(seconds)

    b.bridge._sleep = noted
    await b.bridge.text("click save")
    await until(lambda: session.texts)
    assert not [s for s in waited if 0 < s <= live._FIRST_PICTURE]


async def test_an_old_picture_is_not_sent_as_the_current_one(seen):
    b, session = seen
    await b.bridge.text("one")
    await until(lambda: session.texts)
    b.now += live._STALLED + 1  # the page has stopped sending: that picture is old
    count = len(session.video)
    await b.bridge.text("two")
    await until(lambda: len(session.texts) == 2)
    assert len(session.video) == count
    await later(b, b"back", grey())  # the first to come goes out, though it is the same
    assert videos(session)[count:] == [b"back"]


async def test_a_note_sends_the_current_picture(seen):
    b, session = seen
    b.guard.stop()
    await later(b, b"now", grey(103), 0.5)
    assert b.bridge.set_level("ask")
    await until(lambda: session.texts)
    assert videos(session) == [b"first", b"now"]


# --- actions


async def test_the_result_arrives_changed_or_not(seen):
    b, session = seen
    b.frame_timeout.clear()
    session.say(calls(move("a")))
    await until(lambda: b.frame_waits)
    b.now += 0.2
    await show_screen(b, b"maybe old", grey())
    b.now += 0.2
    await show_screen(b, b"after", grey())
    told = await answer(session)
    assert told.parts[0].inline_data.data == b"after" and videos(session) == [b"first", b"after"]


async def test_speech_does_not_pass_an_old_picture_for_the_result(seen):
    b, session = seen
    b.frame_timeout.clear()
    session.say(calls(move("a")))
    await until(lambda: b.frame_waits)
    session.say(heard("hm"))
    await until(lambda: b.of("transcript"))
    await asyncio.sleep(0.001)
    assert videos(session) == [b"first"] and not session.responses
    b.now += 0.2
    await show_screen(b, b"maybe old", grey())
    b.now += 0.2
    await show_screen(b, b"after", grey())
    assert (await answer(session)).parts[0].inline_data.data == b"after"


async def test_a_picture_only_in_an_answer_does_not_hide_that_the_screen_went_back(seen):
    """The refusal shows a menu that no video had; then it closes."""
    b, session = seen
    b.now += 2
    await b.bridge.text("click it")
    await until(lambda: session.texts)
    b.now += 1.1
    session.say(content(output_transcription=types.Transcription(text="ok")))
    await until(lambda: b.bridge._link.in_turn)
    await show_screen(b, b"still", grey())
    b.now += 0.1
    await show_screen(b, b"menu", grey(200))
    session.say(calls(click("a")))
    refused = await answer(session)
    assert refused.parts[0].inline_data.data == b"menu" and b"menu" not in videos(session)
    await later(b, b"closed", grey())
    assert videos(session)[-1] == b"closed"


async def ask(b, session):
    """The user asks on a still screen, long after the picture was sent."""
    b.now += 1.1
    await show_screen(b, b"same", grey())
    b.now += 0.1
    await b.bridge.text("go on")
    await until(lambda: session.texts)
    b.now += 1.5


async def test_keys_are_allowed_on_a_still_screen_after_our_window_left(seen, rig):
    b, session = seen
    rig.windows.has_focus = True
    b.now += 0.5
    rig.windows.has_focus = False
    for _ in range(3):
        await later(b, b"same", grey())
    assert videos(session) == [b"first", b"same"]  # one since it left
    await ask(b, session)
    session.say(calls(("a", "type_text", {"text": "hi"})))
    assert (await answer(session)).response == SENT


async def test_a_turn_has_not_seen_what_was_skipped_after_it_was_asked_for(seen):
    b, session = seen
    await ask(b, session)
    asked = b.bridge._asked_at
    await later(b, b"same", grey(), 0.1)
    session.say(calls(move("a")))
    await answer(session)
    assert all(shot.after <= asked for shot in b.bridge._link.seen)


async def test_a_skipped_picture_confirms_the_one_that_was_sent(seen):
    b, _ = seen
    sent_at, first = b.bridge._link.sent[-1]
    await later(b, b"same", grey(103))
    at, confirmed = b.bridge._link.sent[-1]
    assert b.bridge._link.sent[0] == (sent_at, first)  # which the model still had then
    assert at == b.now and confirmed.after > first.after
    assert (confirmed.jpeg, confirmed.overview) == (first.jpeg, first.overview)


async def test_an_approved_click_on_a_still_screen_goes_through(bench, rig):  # noqa: F811
    session = FakeSession()
    b = bench(session, blind=False, level="ask", auto=True)
    await b.start()
    for _ in range(4):
        await later(b, b"old", screen())
    assert len(session.video) == 1
    await b.bridge.text("click it")
    b.now += 4
    await show_screen(b, b"old", screen())
    session.say(calls(click("a")))
    assert (await answer(session)).response == SENT and button_presses(rig) == 1


async def test_a_covered_target_is_refused_after_skipped_pictures(seen, rig):
    b, session = seen
    for _ in range(3):
        await later(b, b"same", grey())
    await ask(b, session)
    await show_screen(b, b"covered", grey(200))
    session.say(calls(click("a")))
    assert "screen changed" in (await answer(session)).response["error"]
    assert button_presses(rig) == 0


async def test_a_turn_counts_what_was_skipped(seen):
    b, session = seen
    for _ in range(3):
        await later(b, b"same", grey())
    session.say(
        content(output_transcription=types.Transcription(text="hi")),
        content(
            model_turn=types.Content(
                parts=[types.Part(inline_data=types.Blob(data=bytes(48), mime_type="audio/pcm"))]
            )
        ),
        content(turn_complete=True),
    )
    await until(lambda: any(kind == "turn" for kind, _ in b.records))
    [turn] = [data for kind, data in b.records if kind == "turn"]
    assert (turn["frames"], turn["frames_skipped"]) == (1, 3)


def test_the_model_is_given_video_from_outside_speech():
    """Else a picture that is sent once, while nobody speaks, would be lost."""
    coverage = live.build_config(None, "needed").realtime_input_config.turn_coverage
    assert coverage == types.TurnCoverage.TURN_INCLUDES_AUDIO_ACTIVITY_AND_ALL_VIDEO


async def test_stop_while_a_note_waits_for_its_picture_keeps_it_back(seen):
    """Such a note tells the model to go on."""
    b, session = seen
    link, session.send_gate = b.bridge._link, asyncio.Event()
    link.spawn(
        b.bridge._send_text(
            link, "[skyhand] go on", b.bridge._unless_stopped_since(b.guard.generation)
        )
    )
    await asyncio.sleep(0.001)
    b.guard.stop()
    b.guard.arm()
    session.send_gate.set()
    await until(lambda: len(session.video) == 2)
    await asyncio.sleep(0.001)
    assert not session.texts


async def test_stop_while_the_note_that_they_left_asks_where_they_are(seen, rig, monkeypatch):
    b, session = seen
    link, asked = b.bridge._link, []

    async def there():
        asked.append(True)
        if len(asked) == 2:  # the question right before the note goes out
            b.guard.stop()
        return False

    monkeypatch.setattr(b.bridge._desktop.windows, "user_is_there", there)
    b.bridge._leave_to_user(link, b.guard.generation)
    await until(lambda: len(asked) >= 2)
    await asyncio.sleep(0.01)
    assert not session.texts


async def test_texts_keep_their_order_while_the_first_waits(seen):
    b, session = seen
    link, session.send_gate = b.bridge._link, asyncio.Event()
    link.spawn(b.bridge._send_text(link, "one"))
    await asyncio.sleep(0.001)
    b.now += live._STALLED + 1  # nothing for the second to wait for
    link.spawn(b.bridge._send_text(link, "two"))
    await asyncio.sleep(0.001)
    session.send_gate.set()
    await until(lambda: len(session.texts) == 2)
    assert session.texts == ["one", "two"]


# --- what a turn is taken to have seen


async def menu_opens(b):
    await later(b, b"menu", grey(200), 0.5)  # too soon to go out by itself
    b.now += 0.05


async def test_a_click_is_checked_against_the_picture_sent_with_the_message(seen, rig):
    """The menu that the user wrote about has closed: what was under it must not be clicked."""
    b, session = seen
    await menu_opens(b)
    await b.bridge.text("click that")
    await until(lambda: session.texts)
    assert videos(session) == [b"first", b"menu"]
    await later(b, b"closed", grey(), 1.2)
    session.say(calls(click("a")))
    assert "screen changed" in (await answer(session)).response["error"]
    assert button_presses(rig) == 0


async def test_a_click_on_what_just_opened_goes_through_the_second_time(seen, rig):
    """The text may have overtaken its picture, so the first is refused, with the picture."""
    b, session = seen
    await menu_opens(b)
    await b.bridge.text("click that")
    await until(lambda: session.texts)
    await later(b, b"menu", grey(200), 1.2)
    session.say(calls(click("a")))
    refused = await answer(session)
    assert "screen changed" in refused.response["error"]
    assert refused.parts[0].inline_data.data == b"menu" and button_presses(rig) == 0
    await later(b, b"menu", grey(200), 0.5)
    session.say(calls(click("b")))
    assert (await answer(session, 2)).response == SENT and button_presses(rig) == 1


@pytest.mark.parametrize("now_shown", [100, 200], ids=["closed", "open"])
@pytest.mark.parametrize("how", ["spoken", "spoken after a message", "written"])
@pytest.mark.parametrize("after", [0.6, 1.2])
async def test_a_click_must_fit_every_picture_that_the_model_may_have_used(
    seen, rig, how, after, now_shown
):
    b, session = seen
    if how == "spoken after a message":
        await b.bridge.text("wait")
        await until(lambda: session.texts)
    await menu_opens(b)
    if how == "written":
        await b.bridge.text("click that")
        await until(lambda: session.texts)
    else:
        session.say(heard("click that"))
        await until(lambda: videos(session)[-1] == b"menu")
    await later(b, b"now", grey(now_shown), after)
    session.say(calls(click("a")))
    assert "screen changed" in (await answer(session)).response["error"]
    assert button_presses(rig) == 0


async def test_a_message_whose_picture_failed_does_not_count_as_shown(seen, rig, monkeypatch):
    b, session = seen
    await menu_opens(b)
    send = session.send_realtime_input

    async def no_video(**media):
        if "video" in media:
            raise RuntimeError("gone")
        await send(**media)

    session.send_realtime_input = no_video
    await b.bridge.text("click that")
    await until(lambda: session.texts)
    b.now += 1.2
    await show_screen(b, b"menu", grey(200))
    session.say(calls(click("a")))
    assert "screen changed" in (await answer(session)).response["error"]


@pytest.mark.parametrize("spoken", [False, True])
@pytest.mark.parametrize("think", [5.5, 6.5, 7.5])
async def test_a_slow_answer_still_knows_what_it_had_seen(seen, rig, think, spoken):
    b, session = seen
    for _ in range(9):
        await later(b, b"same", grey(), 1.05)
    b.now += 0.5
    count = len(session.video)
    if spoken:
        session.say(heard("click"))
    else:
        await b.bridge.text("click")
    await until(lambda: len(session.video) > count)
    until_then = b.now + think
    while b.now + 1.05 <= until_then:
        await later(b, b"same", grey(), 1.05)
    session.say(calls(click("a")))
    assert (await answer(session)).response == SENT and button_presses(rig) == 1


# --- a message and the connection


def hold_video(session):
    """Video is stuck from now on, but for one picture each time the gate is released."""
    gate, send = asyncio.Semaphore(0), session.send_realtime_input

    async def held(**media):
        if "video" in media:
            await gate.acquire()
        await send(**media)

    session.send_realtime_input = held
    return gate


@pytest.mark.parametrize("stopped", [False, True])
async def test_a_message_waiting_for_its_picture_goes_to_the_next_connection(
    bench,  # noqa: F811
    stopped,
):
    """Unless STOP came after it: then nothing old may set the model going."""
    first, second = FakeSession(), FakeSession()
    b = bench(first, second)
    await b.start()
    await show_screen(b, b"one", grey())
    hold_video(first)
    await b.bridge.text("hello")
    await asyncio.sleep(0.001)
    assert not first.texts
    if stopped:
        b.guard.stop()
    first.say(GOAWAY)
    await until(lambda: b.states().count("connected") == 2)
    await asyncio.sleep(0.01)
    assert second.texts == ([] if stopped else ["hello"])
    assert videos(second)[:1] == ([] if stopped else [b"one"])
    assert not b.bridge._messages


async def test_a_message_that_was_sent_is_not_sent_again(bench):  # noqa: F811
    first, second = FakeSession(), FakeSession()
    b = bench(first, second)
    await b.start()
    await b.bridge.text("hello")
    await until(lambda: first.texts)
    first.say(GOAWAY)
    await until(lambda: b.states().count("connected") == 2)
    await asyncio.sleep(0.01)
    assert first.texts == ["hello"] and not second.texts


async def test_a_picture_that_was_due_is_still_due_after_a_failure(seen):
    b, session = seen
    session.send_error = RuntimeError("gone")
    session.say(heard("what is this"))
    await until(lambda: b.of("transcript"))
    await asyncio.sleep(0.001)
    session.send_error = None
    await later(b, b"same", grey())
    assert videos(session) == [b"first", b"same"]


async def test_a_message_waits_for_its_own_picture_not_for_any(seen):
    b, session = seen
    gate = hold_video(session)
    await later(b, b"changed", grey(200))  # under way
    await later(b, b"now", grey(210), 0.5)
    await b.bridge.text("what is this")
    gate.release()
    await until(lambda: videos(session) == [b"first", b"changed"])
    await asyncio.sleep(0.01)
    assert not session.texts
    gate.release()
    await until(lambda: session.texts)
    assert videos(session) == [b"first", b"changed", b"now"]


@pytest.mark.parametrize("before", ["message", "speech"])
async def test_a_message_does_not_take_an_earlier_picture_for_its_own(seen, before):
    b, session = seen
    if before == "message":
        await b.bridge.text("one")
        await until(lambda: session.texts)
        gate = hold_video(session)
    else:
        gate = hold_video(session)
        session.say(heard("hm"))
        await until(lambda: b.of("transcript"))
        await asyncio.sleep(0.001)
    count = len(session.texts)
    await later(b, b"now", grey(103), 0.5)
    await b.bridge.text("two")
    await asyncio.sleep(0.01)
    if before == "speech":
        gate.release()
        await asyncio.sleep(0.01)
    assert len(session.texts) == count
    gate.release()
    await until(lambda: len(session.texts) > count)
    assert videos(session)[-1] == b"now"


async def test_the_user_is_back_while_the_note_that_they_left_waits(seen, rig, monkeypatch):
    b, session = seen
    monkeypatch.setattr(live, "_USER_POLL", 0.001)
    gate, link = hold_video(session), b.bridge._link
    b.bridge._leave_to_user(link, b.guard.generation)
    await asyncio.sleep(0.01)
    rig.windows.taken = True
    b.bridge._leave_to_user(link, b.guard.generation)
    gate.release()
    await asyncio.sleep(0.01)
    assert not session.texts
    gate.release()
    rig.windows.taken = False
    await until(lambda: session.texts)
    await asyncio.sleep(0.01)
    assert len(session.texts) == 1


async def test_the_picture_of_an_old_note_is_not_what_a_later_turn_has_seen(seen, rig):
    """The note asked for no reply; the turn answers speech that is not transcribed yet."""
    b, session = seen
    b.guard.level = b.bridge._link.level = "full"
    assert b.bridge.set_level("needed")
    await until(lambda: session.texts)
    for _ in range(18):
        await later(b, b"same", grey(), 1.05)
    for _ in range(3):
        await later(b, b"menu", grey(200), 1.05)
    await later(b, b"closed", grey(), 0.4)
    session.say(calls(click("a")))
    assert "error" in (await answer(session)).response
    assert button_presses(rig) == 0


async def test_a_message_goes_as_soon_as_its_picture_has_though_another_is_skipped(
    seen, monkeypatch
):
    b, session = seen
    monkeypatch.setattr(live, "_TEXT_WAIT", 60)
    gate = hold_video(session)
    b.now += 0.95
    await b.bridge.text("what is this")
    await asyncio.sleep(0.001)
    await later(b, b"same", grey(), 0.1)  # comes while that picture is under way
    gate.release()
    await until(lambda: session.texts)
    assert len(session.video) == 2
