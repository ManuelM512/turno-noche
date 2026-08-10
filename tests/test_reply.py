from jvoice.brain.prompts import conversation_system_prompt
from jvoice.brain.reply import ReplyGenerator, translate_to_spanish
from tests.fakes import FakeGemini


def test_reply_returns_display_and_speech_variants():
    gemini = FakeGemini(["どんな映画（えいが）を見（み）ましたか？"])
    display, speech = ReplyGenerator(gemini).reply("", "映画を見ました")
    assert display == "どんな映画（えいが）を見（み）ましたか？"
    assert speech == "どんな映画を見ましたか？"


def test_reply_sends_learner_text_to_the_model():
    gemini = FakeGemini(["はい"])
    ReplyGenerator(gemini).reply("", "こんにちは")
    assert "こんにちは" in gemini.calls[0]["contents"]


def test_reply_includes_prior_history_when_present():
    gemini = FakeGemini(["はい"])
    ReplyGenerator(gemini).reply("学習者: 最初\n先生: そうですか", "次")
    assert "最初" in gemini.calls[0]["contents"]


def test_reply_strips_surrounding_whitespace():
    gemini = FakeGemini(["  そうですね。  "])
    display, _ = ReplyGenerator(gemini).reply("", "はい")
    assert display == "そうですね。"


def test_opening_asks_the_model_to_start_without_a_learner_turn():
    gemini = FakeGemini(["こんにちは。今日はどうでしたか？"])
    display, speech = ReplyGenerator(gemini).opening()
    assert display == "こんにちは。今日はどうでしたか？"
    assert "学習者:" not in gemini.calls[0]["contents"]


def test_opening_names_the_topic_when_one_was_given():
    gemini = FakeGemini(["旅行は好きですか？"])
    ReplyGenerator(gemini, "N4", "旅行").opening()
    assert "旅行" in gemini.calls[0]["contents"]


def test_opening_strips_reading_annotations_from_the_speech_variant():
    gemini = FakeGemini(["映画（えいが）は好きですか？"])
    display, speech = ReplyGenerator(gemini).opening()
    assert display == "映画（えいが）は好きですか？"
    assert speech == "映画は好きですか？"


def test_a_reply_with_no_text_does_not_crash():
    # generate() returns "" for a filtered candidate; the caller decides.
    assert ReplyGenerator(FakeGemini([""])).reply("", "はい") == ("", "")


def test_translate_returns_spanish_text():
    gemini = FakeGemini(["¿Qué película viste?"])
    assert translate_to_spanish(gemini, "どんな映画を見ましたか？") == "¿Qué película viste?"


def test_translate_asks_for_rioplatense():
    gemini = FakeGemini(["hola"])
    translate_to_spanish(gemini, "こんにちは")
    assert "rioplatense" in gemini.calls[0]["system"].lower()


def test_system_prompt_states_the_level_and_sentence_cap():
    prompt = conversation_system_prompt(level="N4", topic=None)
    assert "N4" in prompt
    # The tutor's replies must be capped at 2-3 sentences. Without this constraint,
    # an unconstrained tutor monologues, which leaves nothing to practise against.
    assert "2〜3文" in prompt


def test_system_prompt_includes_topic_when_given():
    assert "旅行" in conversation_system_prompt(level="N4", topic="旅行")


def test_system_prompt_requires_handing_the_turn_back():
    prompt = conversation_system_prompt(level="N4", topic=None)
    assert "質問" in prompt
