import pytest

from skyhand.safety import Guard, grave_click


def test_starts_disarmed():
    assert Guard().check_action() == "control is off"


def test_budget_and_reset():
    g = Guard(2)
    g.arm()
    assert g.check_action() is None and g.check_action() is None
    assert g.check_action() == "action limit reached, ask the user"
    g.user_spoke()
    assert g.check_action() is None


def test_user_speech_does_not_arm():
    g = Guard()
    g.user_spoke()
    assert not g.armed


def test_stop():
    g = Guard()
    g.arm()
    n = g.generation
    g.stop()
    assert not g.armed and g.generation == n + 1


@pytest.mark.parametrize(
    "keys",
    [
        ["ctrl", "alt", "delete"],
        ["CONTROL", "Alt", "F3"],
        ["ctrl", "alt", "del"],
        ["alt", "sysrq", "b"],
        ["power"],
    ],
)
def test_blocked(keys):
    assert Guard().check_keys(keys) == "blocked key combination"


def test_allowed():
    assert Guard().check_keys(["ctrl", "c"]) is None


@pytest.mark.parametrize(
    "keys",
    [
        ["delete", "alt", "ctrl"],
        ["ctrl", "alt", "shift", "delete"],
        ["ctrl", "alt", "backspace"],
        *[["ctrl", "alt", f"f{n}"] for n in range(1, 13)],
        [" ctrl ", "alt\n", "\tdelete"],
        ["ctrl+alt+delete"],
        ["ctrl + alt", "F1"],
        ["leftctrl", "rightalt", "delete"],
        ["KEY_LEFTCTRL", "KEY_LEFTALT", "KEY_DELETE"],
        ["Control_R", "Alt_L", "F2"],
        ["lctrl", "ralt", "del"],
        ["ctrl", "altgr", "delete"],
        ["ctl", "option", "delete"],
        ["ctrl", "alt", "kpdot"],
        ["Sys_Rq"],
        ["sys rq"],
        ["alt", "printscreen", "b"],
        ["leftalt", "Print_Screen", "b"],
        ["alt", "prtsc"],
        ["KEY_POWER"],
        ["power2"],
        ["Sleep"],
        ["suspend"],
        ["alt", "Sys_Req", "b"],
        ["ctrl", "alt", "KP_Delete"],
        ["ctrl", "alt", "KP_Decimal"],
        ["ALT", "Snapshot"],
    ],
)
def test_blocked_variants(keys):
    assert Guard().check_keys(keys) == "blocked key combination"


@pytest.mark.parametrize(
    "keys",
    [
        ["ctrl", "delete"],
        ["alt", "f4"],
        ["ctrl", "alt", "t"],
        ["ctrl", "shift", "v"],
        ["printscreen"],
        ["ctrl", "+"],
        ["ctrl", "-"],
        ["alt", "left"],
        ["right"],
    ],
)
def test_allowed_variants(keys):
    assert Guard().check_keys(keys) is None


def test_bare_string_is_not_read_as_characters():
    assert Guard().check_keys("ctrl+alt+delete") == "blocked key combination"


def test_disarmed_and_refused_actions_are_not_counted():
    g = Guard(1)
    g.check_action()
    g.arm()
    assert g.check_action() is None


@pytest.mark.parametrize("stop_first", [False, True])
def test_arming_never_resets_budget(stop_first):
    # The model can click the page's switch, off and on again included.
    g = Guard(1)
    g.arm()
    g.check_action()
    if stop_first:
        g.stop()
    g.arm()
    assert g.armed and g.check_action() == "action limit reached, ask the user"
    g.user_spoke()
    assert g.check_action() is None


def test_stop_wins_over_budget_and_speech():
    g = Guard()
    g.arm()
    g.stop()
    g.user_spoke()
    assert g.check_action() == "control is off"


def test_pause_can_be_resumed_but_not_after_a_stop():
    g = Guard()
    g.pause()
    g.resume()
    assert not g.armed  # it was off anyway
    g.arm()
    n = g.generation
    g.pause()
    assert not g.armed and g.generation == n + 1  # what is running ends
    g.resume()
    assert g.armed
    g.pause()
    g.stop()  # the user, in whatever way
    g.resume()
    assert not g.armed
    g.arm()
    g.stop()
    g.resume()
    assert not g.armed


def test_full_level_has_a_higher_limit():
    g = Guard(2)
    g.arm()
    g.level = "full"
    assert [g.check_action() for _ in range(100)] == [None] * 100
    assert g.check_action() == "action limit reached, ask the user"
    g.level = "needed"
    assert g.check_action() == "action limit reached, ask the user"


@pytest.mark.parametrize(
    "target,effect",
    [
        ("the paper plane icon", "send"),
        ("the big blue button", "pay"),
        ("the small icon in the row of notes.txt", "delete"),
        ("the Send button", None),  # left out, or called "other", but described as it is
        ("nút Gửi email", "other"),
        ("nút Thanh toán", None),
        ("nút Xóa hết", None),
        ("nút Xoá", None),
        ("the bin icon in the row of notes.txt", None),
        ("Place order button", None),
    ],
)
def test_a_click_that_sends_pays_or_deletes_is_told_apart(target, effect):
    assert grave_click(target, effect)


@pytest.mark.parametrize(
    "target,effect",
    [
        ("the Save button", "other"),
        ("nút Lưu", "other"),
        ("the Sent folder", "other"),
        ("the Sender column", "other"),
        ("the display settings", "other"),
        ("", "other"),
    ],
)
def test_an_ordinary_click_is_not(target, effect):
    assert not grave_click(target, effect)


@pytest.mark.parametrize("effect", [None, "nonsense", "", ["other"], 0])
def test_a_click_whose_effect_is_not_said_is_taken_to_be_grave(effect):
    assert grave_click("the Save button", effect)
