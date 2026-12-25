"""The chosen language, and what a spoken answer means in it."""

import unicodedata

import pytest

from skyhand.language import VOICES, Language


@pytest.fixture
def path(tmp_path):
    return tmp_path / "skyhand" / "language"


def test_english_until_the_user_chooses(path):
    assert Language().value == Language(path).value == "en"


def test_is_kept_for_the_next_start(path):
    for value in ("vi", "en", "vi"):
        language = Language(path)
        language.save(value)
        assert language.value == Language(path).value == value
    assert path.stat().st_mode & 0o777 == 0o600
    assert path.parent.stat().st_mode & 0o777 == 0o700


@pytest.mark.parametrize("content", [b"", b"fr", b"VI", b"vi en", b'{"language":"vi"}', b"\xff"])
def test_an_invalid_file_means_english(path, content):
    path.parent.mkdir()
    path.write_bytes(content)
    assert Language(path).value == "en"


def test_a_directory_in_its_place_means_english(path):
    path.mkdir(parents=True)
    assert Language(path).value == "en"


def test_what_cannot_be_saved_is_not_used(path):
    path.parent.write_text("in the way")
    language = Language(path)
    with pytest.raises(OSError):
        language.save("vi")
    assert language.value == "en"


def test_only_known_languages_are_kept(path):
    with pytest.raises(ValueError):
        Language(path).save("fr")
    assert not path.exists()


def answer(language, phrase, code="7"):
    return VOICES[language].answer(phrase, code)


@pytest.mark.parametrize(
    "phrase",
    [
        "allow 7",
        "Allow seven.",
        " APPROVE 7! ",
        "Approve, seven",
        "Allow... 7",
        "allow\n7",
    ],
)
def test_english_yes(phrase):
    assert answer("en", phrase) == "yes"


@pytest.mark.parametrize(
    "code,spoken",
    list(VOICES["en"].codes.items()),
)
def test_english_codes(code, spoken):
    for word in spoken:
        assert answer("en", f"allow {word}", code) == answer("en", f"approve {word}", code) == "yes"
        assert answer("en", f"allow {word}", "3" if code == "9" else "9") == "wrong"


def test_english_has_as_many_codes_but_none_that_sounds_like_a_common_word():
    """Gemini was seen to write "allow for" for "allow four", which may never approve."""
    assert not {"2", "4"} & set(VOICES["en"].codes)
    assert len(VOICES["en"].codes) == len(VOICES["vi"].codes) == 8
    assert answer("en", "allow four") == answer("en", "allow two") == "wrong"  # still a guess


@pytest.mark.parametrize(
    "phrase,code",
    [
        # Homophones, which end ordinary phrases such as "what I allow for".
        ("allow to", "3"),
        ("allow too", "3"),
        ("allow for", "5"),
        ("allow fore", "5"),
        ("allow ate", "8"),
        # Ordinary talk with the words or the code in it.
        ("allow", "7"),
        ("approve", "7"),
        ("7", "7"),
        ("seven", "7"),
        ("allow it", "7"),
        ("allow me", "7"),
        ("allow seven days", "7"),
        ("allow 7 minutes", "7"),
        ("allow up to 7", "7"),
        ("allow the 7", "7"),
        ("I approve 7", "7"),
        ("I allow seven", "7"),
        ("we allow 7", "7"),
        ("please allow 7", "7"),
        ("yes allow 7", "7"),
        ("allow allow 7", "7"),
        ("allow 7 7", "7"),
        ("allow 7 no", "7"),
        ("allow 7 or 8", "7"),
        ("don't allow 7", "7"),
        ("don\u2019t allow 7", "7"),
        ("do not approve 7", "7"),
        ("never allow 7", "7"),
        ("disallow 7", "7"),
        ("disapprove 7", "7"),
        ("allowed 7", "7"),
        ("allows seven", "7"),
        ("allowing 7", "7"),
        ("approved 7", "7"),
        ("approves 7", "7"),
        ("approval 7", "7"),
        ("aloud 7", "7"),
        ("a low 7", "7"),
        ("al low 7", "7"),
        ("allow7", "7"),
        ("allow seventh", "7"),
        # Amounts and questions are not answers.
        ("Allow 7%", "7"),
        ("approve $7", "7"),
        ("allow 7°", "7"),
        ("allow +7", "7"),
        ("allow -7", "7"),
        ("allow 7:30", "7"),
        ("approve 7.50", "7"),
        ("approve 7,000", "7"),
        ("Allow 7?", "7"),
        ("allow/7", "7"),
        # The other language's words.
        ("cho phép 7", "7"),
        ("đồng ý bảy", "7"),
        ("allow bảy", "7"),
        ("yes 7", "7"),
        ("ok 7", "7"),
        ("not", "7"),
        ("nope", "7"),
        ("no 7", "7"),
        ("know", "7"),
        ("không", "7"),
        ("", "7"),
    ],
)
def test_other_english_is_no_answer(phrase, code):
    assert answer("en", phrase, code) is None


@pytest.mark.parametrize("phrase", ["allow 3", "Approve three.", "allow 1", "allow 77", "allow 10"])
def test_a_wrong_code(phrase):
    assert answer("en", phrase) == "wrong"


@pytest.mark.parametrize("phrase", ["no", " No. ", "NO!", "No?"])
def test_english_no(phrase):
    assert answer("en", phrase) == "no"


def test_vietnamese_is_as_it_was():
    assert answer("vi", "Cho phép 7.") == answer("vi", "đồng ý bẩy") == "yes"
    assert answer("vi", unicodedata.normalize("NFD", "Đồng ý bảy")) == "yes"
    assert answer("vi", "cho phép 3") == answer("vi", "cho phép 25") == "wrong"
    assert answer("vi", "Không!") == answer("vi", "từ chối") == "no"
    for phrase in ("allow 7", "approve seven", "cho phép seven", "no", "đừng cho phép 7"):
        assert answer("vi", phrase) is None


@pytest.mark.parametrize(
    "speech,count",
    [
        ("Say allow 5", 1),
        ("Should I APPROVE it?", 1),
        ("this is not allowed", 1),
        ("it needs your approval", 1),
        ("Dis allow", 1),
        ("al low", 1),
        ("allow, or approve", 2),
        ("Shall I press Enter? It is a low number.", 0),
        ("cho phép", 0),
    ],
)
def test_words_the_model_must_not_say_in_english(speech, count):
    """More than what approves: its echo may be heard with an ending lost."""
    assert VOICES["en"].count_approvals(speech) == count


def test_words_the_model_must_not_say_in_vietnamese():
    assert VOICES["vi"].count_approvals("chophép hay ĐỒNG Ý, allow") == 2
