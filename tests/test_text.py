from jvoice.text import split_readings


def test_display_keeps_readings_speech_strips_them():
    display, speech = split_readings("どんな映画（えいが）を見（み）ましたか？")
    assert display == "どんな映画（えいが）を見（み）ましたか？"
    assert speech == "どんな映画を見ましたか？"


def test_text_without_readings_is_unchanged_in_both():
    display, speech = split_readings("そうですか。")
    assert display == "そうですか。"
    assert speech == "そうですか。"


def test_handles_ascii_parentheses_too():
    # The model does not always honour full-width parens.
    _, speech = split_readings("映画(えいが)を見ました")
    assert speech == "映画を見ました"


def test_multiple_readings_in_one_sentence():
    _, speech = split_readings("今日（きょう）は天気（てんき）がいいですね")
    assert speech == "今日は天気がいいですね"


def test_empty_string():
    assert split_readings("") == ("", "")
