"""Gate for every mouse and keyboard action the model requests."""

import re
import unicodedata

_BLOCKED_KEY_PARTS = ("sysrq", "sysreq", "power", "sleep", "suspend")
_BLOCKED_WITH_CTRL_ALT = {"delete", "backspace", *(f"f{n}" for n in range(1, 13))}
# Keypad dot is Delete to the Linux console when NumLock is off.
_ALIASES = {
    "control": "ctrl",
    "ctl": "ctrl",
    "option": "alt",
    "altgr": "alt",
    "del": "delete",
    "kpdot": "delete",
    "kpdecimal": "delete",
    "kpdelete": "delete",
}
_SIDED_MODIFIER = re.compile(r"(?:left|right|l|r)?(ctrl|control|ctl|alt)(?:left|right|l|r)?")
# PrintScreen is the SysRq key on Linux, so with Alt it is magic SysRq.
_PRINT_SCREEN = {"print", "printscreen", "printscr", "prtsc", "prtscr", "prtscn", "snapshot"}


def _normalise(name: str) -> str:
    """Reduce spellings such as "KEY_LEFTCTRL" or "Control_R" to one name."""
    name = name.casefold()
    # Separators are dropped, unless the separator is the key itself ("-").
    name = re.sub(r"[\s_-]", "", name) or name
    name = name.removeprefix("key")
    if sided := _SIDED_MODIFIER.fullmatch(name):
        name = sided[1]
    return _ALIASES.get(name, name)


# What the user lets run without asking, from the least to the most:
# "ask": nothing that presses something; "needed": clicks, drags and the keys that do
# as much, but not what can submit, delete or run; "full": everything.
LEVELS = ("ask", "needed", "full")
DEFAULT_LEVEL = "needed"
# In "full" the user is not needed between steps, so a long task must fit; it still
# ends a model that goes round in circles.
_FULL_ACTIONS = 100


# A click that does one of these at once is asked by the program: the instruction alone was
# seen to let the model press "send" without a word.
# Only "other" says that it does none of these: anything else, or nothing, is asked.
# What gives it away in the model's description of the control, when it says "other" all the same.
_GRAVE_WORDS = re.compile(
    r"\b(send|sends|sending|submit|pay|pays|paying|buy|purchase|checkout|check out|place order|"
    r"transfer money|delete|deletes|deleting|remove|erase|wipe|discard|trash|bin icon|"
    r"recycle bin|gửi|thanh toán|mua|đặt hàng|chuyển tiền|chuyển khoản|xóa|xoá|thùng rác)\b"
)


def grave_click(target: str, effect: object) -> bool:
    """Whether a click sends, pays or deletes, by what the model says of it.

    It can be wrong both ways: it rests on the model's word for what it clicks.
    """
    said = " ".join(unicodedata.normalize("NFC", target).casefold().split())
    return effect != "other" or bool(_GRAVE_WORDS.search(said))


class Guard:
    def __init__(self, max_actions: int = 15):
        self.max_actions = max_actions
        self.armed = False
        # One of LEVELS. Only the user may raise it, see LiveBridge.set_level.
        self.level = DEFAULT_LEVEL
        self.generation = 0
        self.stops = 0  # by the user, not by the end of a session
        self._paused: int | None = None  # the generation that pause() began
        self._used = 0
        # Spoken approval codes that were wrong. Here, as the guard outlives every
        # session: only starting skyhand again gives new guesses.
        self.wrong_codes = 0

    def arm(self) -> None:
        # The action budget is left alone: the model moves the mouse, so it can
        # click the page's switch. Only user_spoke() resets it, for what is surely the user.
        self.armed = True

    def arm_at_start(self, stops: int) -> None:
        """As the "full" level does by itself, unless STOP has come since `stops` was read."""
        if self.level == "full" and self.stops == stops:
            self.arm()

    def stop(self) -> None:
        self.stops += 1
        self.release()

    def release(self) -> None:
        """Turn control off, though nobody pressed STOP."""
        self.armed = False
        self.generation += 1

    def pause(self) -> None:
        """Stop, but let resume() turn control on again unless anything else stops it too."""
        if self.armed:
            self.release()
            self._paused = self.generation

    def resume(self) -> None:
        if self._paused == self.generation:
            self.armed = True
        self._paused = None

    def user_spoke(self) -> None:
        self._used = 0

    def check_action(self) -> str | None:
        """Return None and count the action if allowed, else the reason."""
        if not self.armed:
            return "control is off"
        full = self.level == "full"
        if self._used >= (max(self.max_actions, _FULL_ACTIONS) if full else self.max_actions):
            return "action limit reached, ask the user"
        self._used += 1
        return None

    def check_keys(self, keys: list[str]) -> str | None:
        """Return the reason a key combination is refused, or None."""
        if isinstance(keys, str):
            keys = [keys]
        names = {_normalise(part) for key in keys for part in key.split("+")}
        if (
            any(part in name for name in names for part in _BLOCKED_KEY_PARTS)
            or ({"ctrl", "alt"} <= names and names & _BLOCKED_WITH_CTRL_ALT)
            or ("alt" in names and names & _PRINT_SCREEN)
        ):
            return "blocked key combination"
        return None
