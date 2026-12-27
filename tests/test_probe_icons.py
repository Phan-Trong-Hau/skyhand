"""scripts/probe_icons.py and its made-up screens, without the network."""

import importlib.util
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))  # where it finds icon_screens
import icon_screens

spec = importlib.util.spec_from_file_location(
    "skyhand_probe_icons", ROOT / "scripts" / "probe_icons.py"
)
probe = importlib.util.module_from_spec(spec)
sys.modules["skyhand_probe_icons"] = probe
spec.loader.exec_module(probe)


def ends(path):
    return [(round(x, 3), round(y, 3)) for line in icon_screens.strokes(path) for x, y in line]


def test_relative_and_absolute_lines_of_a_path():
    assert ends("M1 2l3 4H9v-1z") == [(1, 2), (4, 6), (9, 6), (9, 5), (1, 2)]


def test_numbers_after_a_move_are_lines():
    assert ends("m15 14 5-5-5-5") == [(15, 14), (20, 9), (15, 4)]


def test_an_arc_ends_where_it_should_and_takes_the_right_way_round():
    line = icon_screens.strokes("M0 5a5 5 0 0110 0")[0]  # the flags without spaces
    assert line[-1] == pytest.approx((10, 5))
    assert min(y for _, y in line) == pytest.approx(0)  # over the top: clockwise on a screen


@pytest.mark.parametrize("kind", icon_screens.KINDS)
def test_a_screen_has_its_target_and_no_buttons_over_each_other(kind):
    screen, target = icon_screens.desktop(3, kind)
    assert target.kind == kind and target in screen.targets
    assert set(target.asked) == {"en", "vi"}
    for each in screen.targets:
        left, top, right, bottom = each.box
        assert screen.at((left + right) / 2, (top + bottom) / 2) is each
        assert 0 <= left < right <= icon_screens.WIDTH and 0 <= top < bottom <= icon_screens.HEIGHT


def test_no_two_buttons_of_a_screen_are_asked_for_in_the_same_words():
    for kind in icon_screens.KINDS:
        screen, _ = icon_screens.desktop(5, kind)
        for language in ("en", "vi"):
            asked = [target.asked[language] for target in screen.targets]
            assert len(asked) == len(set(asked))


def test_the_same_seed_gives_the_same_screen():
    first, second = (icon_screens.desktop(7, "row") for _ in range(2))
    assert first[1] == second[1] and first[0].image.tobytes() == second[0].image.tobytes()


def test_a_click_on_the_next_button_is_another_one():
    screen, target = icon_screens.desktop(1, "format")
    x, y = (target.box[0] + target.box[2]) / 2, (target.box[1] + target.box[3]) / 2
    assert probe.judge(screen, target, x, y) == {"hit": True, "other": False, "dx": 0, "dy": 0}
    assert probe.judge(screen, target, 700, 1000) | {"dx": 0, "dy": 0} == {
        "hit": False,
        "other": False,
        "dx": 0,
        "dy": 0,
    }


def test_the_mouse_tells_where_it_pressed():
    pressed = []
    mouse = probe._Mouse(lambda x, y: pressed.append((round(x), round(y))))
    for etype, code, value in ((3, 0, 32768), (3, 1, 65535), (1, 272, 1), (1, 272, 0)):
        mouse.write(etype, code, value)
    assert pressed == [(960, 1080)]


def test_the_sign_test():
    assert probe.sign_test(0, 0) == 1
    assert probe.sign_test(5, 0) == pytest.approx(2 / 32)


def test_the_report_leaves_out_failed_sessions():
    asked = {"kind": "row", "step": 0, "late": False, "hit": True}
    lines = [
        {"variant": "app", "seed": 1, "asked": [asked]},
        {"variant": "app", "seed": 2, "asked": [asked], "failed": "quota"},
    ]
    assert "1/1" in probe.report(lines) and "2/2" not in probe.report(lines)


def test_it_does_not_run_without_consent(capsys):
    with pytest.raises(SystemExit):
        probe.main([])
    assert "--yes-use-quota" in capsys.readouterr().err


def test_the_report_counts_clicks_that_the_second_look_spoiled():
    base = {"kind": "row", "late": False, "first_hit": True, "look_found": True}
    asked = [
        base | {"step": 0, "hit": False, "dx": 30},  # spoiled
        base | {"step": 1, "hit": True, "dx": 0},
        base | {"step": 2, "hit": False},  # not clicked at all
        base | {"step": 3, "hit": False, "dx": 30, "first_hit": False},
    ]
    report = probe.report([{"variant": "app", "seed": 1, "asked": asked}])
    row = next(line for line in report.splitlines() if line.startswith("right, then wrong"))
    assert row.split()[-1] == "1"


def test_a_disagreement_of_the_second_look_is_not_one_without_answer():
    asked = [
        {
            "kind": "row",
            "step": 0,
            "late": False,
            "hit": False,
            "look_found": False,
            "look_doubt": True,
        }
    ]
    lines = probe.report([{"variant": "app", "seed": 1, "asked": asked}]).splitlines()
    cells = {line[:24].strip(): line.split()[-1] for line in lines}
    assert cells["2nd look unanswered"] == "0" and cells["2nd look disagreed"] == "1"


def test_one_variant_sends_the_close_up_alone_and_the_app_does_not():
    assert probe.VARIANTS["close_up"].close_up_only and probe.VARIANTS["close_up"].second_look
    assert not probe.VARIANTS["app"].close_up_only
