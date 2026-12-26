"""The language skyhand speaks, and the words that approve or refuse in it."""

import logging
import re
import unicodedata
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from .config import replace_file

log = logging.getLogger(__name__)


ANY = "any"
# What Gemini is told the speech may be, by the user's choice.
HEARD: dict[str, tuple[str, ...]] = {ANY: (), "vi": ("vi-VN",), "en": ("en-US",)}


class Language:
    """The user's choice, kept in a file that holds only its code. Any other means English."""

    def __init__(self, path: Path | None = None):
        self._path = path
        self.value = _read(path)

    def save(self, value: str) -> None:
        if value not in VOICES:
            raise ValueError("unknown language")
        if self._path:
            self._path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            replace_file(self._path, f"{value}\n".encode())
        self.value = value


class Hearing:
    """Which language the user speaks, so that noise is not heard as another. "any": not said."""

    def __init__(self, path: Path | None = None):
        self._path = path
        self.value = _read(path, HEARD, ANY)

    def save(self, value: str) -> None:
        if value not in HEARD:
            raise ValueError("unknown language")
        if self._path:
            self._path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            replace_file(self._path, f"{value}\n".encode())
        self.value = value


def _read(path: Path | None, known=None, default: str = "") -> str:
    known, default = known or VOICES, default or DEFAULT_LANGUAGE
    try:
        saved = path.read_text(encoding="utf-8").strip() if path else default
    except FileNotFoundError:
        return default
    except (OSError, UnicodeError) as exc:
        log.warning("language unreadable (%s)", type(exc).__name__)
        return default
    return saved if saved in known else default


@dataclass(frozen=True)
class Voice:
    """One language. Only its own words approve, so that there are few to say by chance."""

    name: str  # for the model
    yes: tuple[str, ...]  # one of them and the code, and nothing else, approve
    no: tuple[str, ...]
    # The number a spoken approval must carry, and the ways it may be transcribed.
    codes: Mapping[str, set[str]]
    # What the model must not say: the microphone may hear it, with an ending lost.
    unsayable: tuple[str, ...]
    ban: str  # the same for the model
    sure: str  # the question it asks before it deletes or sends
    denied: str  # what it is told of a refusal, without those words: it repeats what it reads
    replies: frozenset[str]  # each a whole answer, which tells the user from an echo
    stop: str  # on the button on the screen, as stop_button.py draws it
    other_numbers: frozenset[str] = frozenset()  # never the code, but a guess all the same
    # What an answer may be written with; other signs make it an amount or a question.
    plain: re.Pattern = re.compile(r".*", re.DOTALL)

    def answer(self, phrase: str, code: str) -> Literal["yes", "no", "wrong"] | None:
        """What the whole of what the user said between two pauses answers, if anything."""
        said = words(phrase)
        if " ".join(said) in self.no:
            return "no"
        if " ".join(said[:-1]) not in self.yes or not self.plain.fullmatch(phrase):
            return None
        if said[-1] in self.codes[code]:
            return "yes"
        return "wrong" if self._is_code(said[-1]) else None

    def refuses(self, message: str) -> bool:
        """Whether a typed message begins with a refusal."""
        start = " ".join(words(message)) + " "
        return any(start.startswith(f"{phrase} ") for phrase in self.no)

    def count_approvals(self, speech: str) -> int:
        # Spaces are ignored, as the pieces of a transcript may drop them.
        joined = "".join(words(speech))
        return sum(joined.count(phrase) for phrase in self.unsayable)

    def may_be_number(self, word: str) -> bool:
        """Whether it is a number, or sounds like one."""
        return any(c.isdigit() for c in word) or self._is_code(word) or word in _LIKE_NUMBERS

    def _is_code(self, word: str) -> bool:
        return (
            word.isdecimal()
            or word in self.other_numbers
            or any(word in spoken for spoken in self.codes.values())
        )


_LIKE_NUMBERS = {"won", "to", "too", "tree", "free", "for", "sex", "ate", "tin", "zero"}


def words(speech: str) -> list[str]:
    return re.findall(r"\w+", unicodedata.normalize("NFC", speech).casefold())


DEFAULT_LANGUAGE = "en"
VOICES = {
    "en": Voice(
        name="English",
        yes=("allow", "approve"),
        no=("no",),
        # Neither 2 nor 4: "allow four" was seen transcribed as "allow for", and that is
        # ordinary talk, which must not approve.
        codes={
            "3": {"3", "three"},
            "5": {"5", "five"},
            "6": {"6", "six"},
            "7": {"7", "seven"},
            "8": {"8", "eight"},
            "9": {"9", "nine"},
            "10": {"10", "ten"},
            "11": {"11", "eleven"},
        },
        other_numbers=frozenset({"one", "two", "four", "twelve"}),
        unsayable=("allow", "approv"),
        ban=(
            'Never say the words "allow" or "approve" in any form, such as "allowed" or '
            '"approval", not even in a question or when you read the screen aloud: they are how '
            'the user answers the program. Say "let", "agree" or "that button" instead. '
        ),
        sure="Are you sure?",
        denied="the user said no, or did not answer",
        replies=frozenset({"yes", "yeah", "no", "nope"}),
        stop="STOP",
        plain=re.compile(r"[\w\s.,!…]*"),
    ),
    "vi": Voice(
        name="Vietnamese",
        yes=("cho phép", "đồng ý"),
        no=("không", "từ chối"),
        codes={
            "2": {"2", "hai"},
            "3": {"3", "ba"},
            "4": {"4", "bốn", "tư"},
            "5": {"5", "năm"},
            "6": {"6", "sáu"},
            "7": {"7", "bảy", "bẩy"},
            "8": {"8", "tám"},
            "9": {"9", "chín"},
        },
        unsayable=("chophép", "đồngý"),
        ban=(
            'Never say the words "cho phép" or "đồng ý", not even in a question: they are how the '
            "user answers the program. "
        ),
        sure="Bạn có chắc không?",
        denied="user did not approve",
        replies=frozenset({"có", "ừ", "vâng", "dạ", "không"}),
        stop="DỪNG",
    ),
}
