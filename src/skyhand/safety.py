"""Gate for every mouse and keyboard action the model requests."""

import re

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


class Guard:
    def __init__(self, max_actions: int = 15):
        self.max_actions = max_actions
        self.armed = False
        # Whether clicks, drags and the keys that do as much run without asking. Only the user may
        # set it, see LiveBridge.set_click_mode; it ends with the page's session.
        self.fast = False
        self.generation = 0
        self._used = 0
        # Spoken approval codes that were wrong. Here, as the guard outlives every
        # session: only starting skyhand again gives new guesses.
        self.wrong_codes = 0

    def arm(self) -> None:
        # The action budget is left alone: the model moves the mouse, so it can
        # click the page's switch. Only user_spoke() resets it.
        self.armed = True

    def stop(self) -> None:
        self.armed = False
        self.generation += 1

    def user_spoke(self) -> None:
        self._used = 0

    def check_action(self) -> str | None:
        """Return None and count the action if allowed, else the reason."""
        if not self.armed:
            return "control is off"
        if self._used >= self.max_actions:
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
