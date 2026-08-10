from jvoice.config import parse_args
from jvoice.models import Turn
from jvoice.session import Session, MAX_VERBATIM_TURNS


def _cfg(mode="partner"):
    return parse_args(["--mode", mode], env={"GEMINI_API_KEY": "k"})


def test_new_session_has_no_turns():
    s = Session(_cfg())
    assert s.log.turns == []
    assert s.log.mode == "partner"


def test_add_turn_appends_to_log():
    s = Session(_cfg())
    s.add_turn("こんにちは", "こんにちは！", [])
    assert len(s.log.turns) == 1
    assert s.log.turns[0].learner_text == "こんにちは"


def test_recent_returns_only_the_last_n_turns():
    s = Session(_cfg())
    for i in range(20):
        s.add_turn(f"L{i}", f"T{i}", [])
    recent = s.recent(3)
    assert len(recent) == 3
    assert recent[-1].learner_text == "L19"


def test_prompt_transcript_is_capped_to_max_verbatim_turns():
    # Free-tier token limits make context trimming load-bearing.
    s = Session(_cfg())
    for i in range(MAX_VERBATIM_TURNS + 10):
        s.add_turn(f"L{i}", f"T{i}", [])
    text = s.transcript_for_prompt()
    assert "L0" not in text
    assert f"L{MAX_VERBATIM_TURNS + 9}" in text


def test_prompt_transcript_omits_the_empty_half_of_a_half_turn():
    # The tutor's opening has no learner line; a filtered reply has no tutor
    # line. Emitting the blank half teaches the model that empty turns are fine.
    s = Session(_cfg())
    s.add_turn("", "こんにちは。始めましょう。", [])
    s.add_turn("はい", "", [])
    text = s.transcript_for_prompt()
    assert text == "先生: こんにちは。始めましょう。\n学習者: はい"


def test_prompt_transcript_labels_speakers():
    s = Session(_cfg())
    s.add_turn("おはよう", "おはようございます", [])
    text = s.transcript_for_prompt()
    assert "学習者: おはよう" in text
    assert "先生: おはようございます" in text
