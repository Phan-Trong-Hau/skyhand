"""Pasting, and giving the user's clipboard back. The compositor and wl-copy are stand-ins."""

import asyncio
import logging
import os

import pytest
from fake_compositor import CLIPBOARD, FakeCompositor

from skyhand import clipboard as module
from skyhand.clipboard import Clipboard

TEXT = "text/plain;charset=utf-8"
SECRET = "correct horse"


class Rig:
    def __init__(self, tmp_path):
        self.compositor = FakeCompositor(tmp_path / "wayland")
        self.compositor.copied = {"text/html": b"<b>mine</b>", TEXT: "của tôi".encode()}
        self.put: list[str] = []  # by wl-copy
        self.kept: list[str] = []  # by wl-copy as the program ends
        self.fails = False
        self.clipboard = Clipboard(tmp_path / "wayland", self.wl_copy, self.kept.append)

    async def wl_copy(self, text):
        if self.fails:
            raise RuntimeError("wl-copy failed")
        self.put.append(text)
        await asyncio.to_thread(self.compositor.copy, {TEXT: text.encode()})

    async def paste(self, kind=TEXT):
        """An application pastes; its text comes from the event loop, so not on that."""
        got = await asyncio.to_thread(self.compositor.paste, kind)
        return got if got is None else got.decode()

    async def typed(self, text="new"):
        """The text is there and ctrl+v has gone out, but nobody has asked for it yet."""
        await self.clipboard(text)
        self.clipboard.pasting(True)

    async def over(self):
        async with asyncio.timeout(3):
            while self.clipboard.busy:
                await asyncio.sleep(0.005)


@pytest.fixture
async def rig(tmp_path, monkeypatch):
    monkeypatch.setattr(module, "_QUIET", 0.05)
    monkeypatch.setattr(module, "_READ", 0.1)
    rig = Rig(tmp_path)
    yield rig
    rig.clipboard.close()
    rig.compositor.close()
    await asyncio.sleep(0)


async def test_the_users_text_comes_back_after_the_paste(rig):
    await rig.typed()
    assert rig.put == []
    assert await rig.paste() == "new"
    await rig.over()
    assert rig.put == ["của tôi"] and await rig.paste() == "của tôi"


async def test_never_before_the_paste_has_landed(rig):
    """However long the application takes to ask for it."""
    await rig.typed()
    await asyncio.sleep(0.2)
    assert rig.put == [] and rig.clipboard.busy
    assert await rig.paste() == "new"
    await rig.over()
    assert rig.put == ["của tôi"]


async def test_an_application_may_ask_more_than_once(rig, monkeypatch):
    monkeypatch.setattr(module, "_QUIET", 0.15)
    await rig.typed()
    for kind in (TEXT, "UTF8_STRING", "text/plain"):
        assert await rig.paste(kind) == "new"
        await asyncio.sleep(0.1)
    assert rig.put == []
    await rig.over()
    assert rig.put == ["của tôi"]


async def test_a_paste_that_never_comes_leaves_the_typed_text(rig, monkeypatch):
    """As in a terminal, where ctrl+shift+v follows, perhaps much later."""
    monkeypatch.setattr(module, "_GIVE_UP", 0.05)
    await rig.typed()
    await rig.over()
    assert rig.put == ["new"]


async def test_text_that_something_else_reads_first_stays(rig):
    """A clipboard manager does so: after that nobody can say who has asked."""
    await rig.clipboard("new")
    assert await rig.paste() == "new"
    rig.clipboard.pasting(True)
    await rig.over()
    assert rig.put == ["new"]


async def test_it_comes_back_at_once_if_the_keys_were_not_sent(rig):
    await rig.clipboard("new")
    rig.clipboard.pasting(False)
    await rig.over()
    assert rig.put == ["của tôi"]


async def test_two_texts_in_a_row(rig):
    """The second must not take the first for the user's."""
    await rig.typed("one")
    assert await rig.paste() == "one"
    await rig.typed("two")
    assert await rig.paste() == "two"
    await rig.over()
    assert rig.put == ["của tôi"] and rig.compositor.reads == 1


async def test_what_the_user_copies_meanwhile_stays(rig):
    await rig.typed()
    assert await rig.paste() == "new"
    rig.compositor.copy({TEXT: b"newer"})
    await rig.over()
    assert rig.put == [] and await rig.paste() == "newer"


async def test_what_the_user_copied_between_two_texts_is_what_comes_back(rig):
    await rig.typed("one")
    rig.compositor.copy({TEXT: b"newer"})
    await rig.typed("two")
    assert await rig.paste() == "two"
    await rig.over()
    assert rig.put == ["newer"]


@pytest.mark.parametrize(
    "copied",
    [
        {},
        {"image/png": b"x"},
        {TEXT: b"\xff"},
        {TEXT: b""},
        {TEXT: b"x" * (module._MAX + 1)},
        {TEXT: SECRET.encode(), "x-kde-passwordManagerHint": b"secret"},
    ],
    ids=["nothing", "a picture", "not text", "empty", "too long", "a password"],
)
async def test_what_cannot_be_given_back_is_overwritten_as_before(rig, copied):
    rig.compositor.copied = copied
    await rig.typed()
    assert rig.put == ["new"] and not rig.clipboard.busy
    if "x-kde-passwordManagerHint" in copied:
        assert rig.compositor.reads == 0  # not even read


@pytest.mark.parametrize("trouble", ["hangs", "no protocol", "no compositor"])
async def test_a_clipboard_that_cannot_be_read_does_not_stop_the_typing(rig, trouble):
    if trouble == "hangs":
        rig.compositor.hangs = True
    elif trouble == "no protocol":
        rig.compositor.globals = {
            n: name for n, name in rig.compositor.globals.items() if name != CLIPBOARD
        }
    else:
        rig.clipboard = Clipboard(None, rig.wl_copy, rig.kept.append)
    async with asyncio.timeout(1):
        await rig.typed()
    assert rig.put == ["new"] and not rig.clipboard.busy


async def test_the_program_ends_before_it_is_back(rig):
    await rig.typed()
    rig.clipboard.close()
    assert rig.kept == ["của tôi"]
    rig.clipboard.close()
    assert rig.kept == ["của tôi"]


async def test_nothing_of_it_is_logged(rig, caplog):
    caplog.set_level(logging.DEBUG)
    rig.compositor.copied = {TEXT: SECRET.encode()}
    await rig.typed()
    assert SECRET not in repr(vars(rig.clipboard))
    rig.fails = True
    assert await rig.paste() == "new"
    async with asyncio.timeout(2):
        while "not given back" not in caplog.text:
            await asyncio.sleep(0.005)
    assert SECRET not in caplog.text and "new" not in caplog.text


async def test_no_file_is_left_open(rig):
    before = len(os.listdir("/proc/self/fd"))
    for _ in range(3):
        await rig.typed()
        await rig.paste()
        await rig.over()
    await asyncio.sleep(0.05)
    assert len(os.listdir("/proc/self/fd")) <= before + 1  # the stand-in's end
