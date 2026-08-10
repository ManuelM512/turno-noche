import json
from jvoice.brain.analyst import Analyst, CORRECTION_SCHEMA
from jvoice.brain.prompts import ANALYST_SYSTEM
from tests.fakes import FakeGemini


def _payload(items):
    return json.dumps(items, ensure_ascii=False)


def test_parses_corrections_from_json():
    gemini = FakeGemini([_payload([{
        "kind": "grammar",
        "original": "映画を見に行きます",
        "corrected": "映画を見に行きました",
        "explanation": "Hablabas de ayer, asi que va en pasado.",
        "severity": 7,
        "recast": "行きましたね",
    }])])
    out = Analyst(gemini).analyze("昨日、映画を見に行きます", "")
    assert len(out) == 1
    assert out[0].kind == "grammar"
    assert out[0].severity == 7


def test_empty_list_when_nothing_is_wrong():
    assert Analyst(FakeGemini([_payload([])])).analyze("こんにちは", "") == []


def test_malformed_json_yields_no_corrections_instead_of_crashing():
    # A bad analyst response must never take the conversation down.
    assert Analyst(FakeGemini(["not json at all"])).analyze("はい", "") == []


def test_invalid_items_are_dropped_but_valid_ones_survive():
    gemini = FakeGemini([_payload([
        {"kind": "nonsense", "original": "a", "corrected": "b",
         "explanation": "c", "severity": 5},
        {"kind": "naturalness", "original": "d", "corrected": "e",
         "explanation": "f", "severity": 3},
    ])])
    out = Analyst(gemini).analyze("x", "")
    assert len(out) == 1
    assert out[0].kind == "naturalness"


def test_out_of_range_severity_is_clamped_not_rejected():
    gemini = FakeGemini([_payload([{
        "kind": "grammar", "original": "a", "corrected": "b",
        "explanation": "c", "severity": 47,
    }])])
    out = Analyst(gemini).analyze("x", "")
    assert out[0].severity == 10


def test_schema_is_sent_with_the_request():
    gemini = FakeGemini([_payload([])])
    Analyst(gemini).analyze("はい", "")
    assert gemini.calls[0]["schema"] == CORRECTION_SCHEMA


def test_prompt_anchors_the_severity_bands():
    # Without anchors a 1-10 scale drifts and --recast-threshold means nothing.
    assert "8" in ANALYST_SYSTEM and "10" in ANALYST_SYSTEM


def test_recast_rule_carries_the_configured_threshold():
    # The prompt used to hardcode 8, so `--recast-threshold 5` was inert: the
    # model returned recast=null for a severity-6 error and nothing was spoken.
    gemini = FakeGemini([_payload([])])
    Analyst(gemini, "N4", recast_threshold=5).analyze("はい", "")
    system = gemini.calls[0]["system"]
    assert "severity >= 5" in system
    assert "severity < 5" in system
    assert "severity >= 8" not in system


def test_recast_rule_defaults_to_eight():
    gemini = FakeGemini([_payload([])])
    Analyst(gemini).analyze("はい", "")
    assert "severity >= 8" in gemini.calls[0]["system"]


def test_severity_bands_do_not_move_with_the_threshold():
    # The bands anchor the meaning of the 1-10 scale; only the recast rule is
    # configurable. If the bands shifted, severity would mean something
    # different in every session and the report would be incomparable.
    gemini = FakeGemini([_payload([])])
    Analyst(gemini, "N4", recast_threshold=3).analyze("はい", "")
    system = gemini.calls[0]["system"]
    assert "1-3" in system and "4-7" in system and "8-10" in system


def test_prompt_demands_rioplatense_explanations():
    assert "rioplatense" in ANALYST_SYSTEM.lower()
    assert "voseo" in ANALYST_SYSTEM.lower()


def test_non_string_recast_is_dropped_not_stringified():
    # A malformed recast (array/object instead of a string) must be discarded.
    # Coercing it with str() produced the literal text "['a', 'b']" -- which
    # was then handed to VOICEVOX and spoken aloud.
    gemini = FakeGemini([_payload([{
        "kind": "grammar", "original": "a", "corrected": "b",
        "explanation": "c", "severity": 9, "recast": ["a", "b"],
    }])])
    out = Analyst(gemini).analyze("x", "")
    assert len(out) == 1
    assert out[0].recast is None


def test_pattern_is_parsed_and_stripped():
    gemini = FakeGemini([_payload([{
        "kind": "grammar", "original": "a", "corrected": "b",
        "explanation": "c", "severity": 5, "pattern": "  partícula に  ",
    }])])
    assert Analyst(gemini).analyze("x", "")[0].pattern == "partícula に"


def test_missing_or_non_string_pattern_becomes_empty():
    gemini = FakeGemini([_payload([
        {"kind": "grammar", "original": "a", "corrected": "b",
         "explanation": "c", "severity": 5},
        {"kind": "grammar", "original": "d", "corrected": "e",
         "explanation": "f", "severity": 5, "pattern": ["に", "を"]},
    ])])
    out = Analyst(gemini).analyze("x", "")
    assert [c.pattern for c in out] == ["", ""]


def test_pattern_is_required_by_the_schema():
    # Without it the model omits the field and every error looks like a
    # one-off in the report.
    assert "pattern" in CORRECTION_SCHEMA["items"]["required"]
    assert "pattern" in CORRECTION_SCHEMA["items"]["properties"]


def test_prompt_asks_for_a_reusable_pattern_label():
    assert "pattern" in ANALYST_SYSTEM
    assert "partícula に" in ANALYST_SYSTEM


def test_whitespace_only_recast_becomes_none():
    gemini = FakeGemini([_payload([{
        "kind": "grammar", "original": "a", "corrected": "b",
        "explanation": "c", "severity": 9, "recast": "   ",
    }])])
    out = Analyst(gemini).analyze("x", "")
    assert out[0].recast is None


def test_pronunciation_kind_is_dropped():
    # The analyst reads text only and must never emit pronunciation
    # corrections, even though "pronunciation" is a valid Correction kind
    # elsewhere (reserved for a future audio-based module).
    gemini = FakeGemini([_payload([{
        "kind": "pronunciation", "original": "a", "corrected": "b",
        "explanation": "c", "severity": 5,
    }])])
    out = Analyst(gemini).analyze("x", "")
    assert out == []


def test_unhashable_kind_is_dropped_without_aborting_the_batch():
    gemini = FakeGemini([_payload([
        {"kind": ["not", "hashable"], "original": "a", "corrected": "b",
         "explanation": "c", "severity": 5},
        {"kind": "naturalness", "original": "d", "corrected": "e",
         "explanation": "f", "severity": 3},
    ])])
    out = Analyst(gemini).analyze("x", "")
    assert len(out) == 1
    assert out[0].kind == "naturalness"


def test_negative_severity_is_clamped_to_the_floor_not_rejected():
    gemini = FakeGemini([_payload([{
        "kind": "grammar", "original": "a", "corrected": "b",
        "explanation": "c", "severity": -5,
    }])])
    out = Analyst(gemini).analyze("x", "")
    assert out[0].severity == 1
