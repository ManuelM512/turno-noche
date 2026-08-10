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


def test_prompt_demands_rioplatense_explanations():
    assert "rioplatense" in ANALYST_SYSTEM.lower()
    assert "voseo" in ANALYST_SYSTEM.lower()


def test_non_string_recast_is_never_passed_through_as_a_list():
    # A malformed recast (array/object instead of a string) must never reach
    # Correction.recast unchanged -- that's exactly the shape of bad output
    # this parser exists to absorb.
    gemini = FakeGemini([_payload([{
        "kind": "grammar", "original": "a", "corrected": "b",
        "explanation": "c", "severity": 9, "recast": ["a", "b"],
    }])])
    out = Analyst(gemini).analyze("x", "")
    assert len(out) == 1
    assert out[0].recast is None or isinstance(out[0].recast, str)
    assert not isinstance(out[0].recast, list)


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
