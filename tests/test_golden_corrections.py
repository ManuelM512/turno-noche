"""Opt-in checks against the real API: pytest -m live

These verify the analyst catches real errors. They cost quota and are flaky by
nature, so they never run in the default suite.
"""
import os
import pytest

from jvoice.brain.analyst import Analyst
from jvoice.brain.gemini import GeminiClient
from jvoice.config import DEFAULT_MODEL

pytestmark = [
    pytest.mark.live,
    pytest.mark.skipif(not os.environ.get("GEMINI_API_KEY"),
                       reason="needs GEMINI_API_KEY"),
]


@pytest.fixture(scope="module")
def analyst():
    return Analyst(GeminiClient(os.environ["GEMINI_API_KEY"], DEFAULT_MODEL))


def _all_text(corrections):
    return " ".join(c.corrected + " " + c.explanation for c in corrections)


def test_catches_past_tense_error(analyst):
    out = analyst.analyze("昨日、映画を見に行きます", "")
    assert out, "no detectó el error de tiempo verbal"
    assert "行きました" in _all_text(out)


def test_catches_wrong_particle(analyst):
    out = analyst.analyze("私は学校に行きました。友達を会いました", "")
    assert out
    assert "友達に" in _all_text(out)


def test_correct_sentence_produces_no_corrections(analyst):
    # False positives destroy trust faster than misses do.
    assert analyst.analyze("今日はいい天気ですね", "") == []


def test_explanations_use_voseo(analyst):
    out = analyst.analyze("昨日、映画を見に行きます", "")
    text = _all_text(out).lower()
    assert any(v in text for v in ("fijate", "tenés", "acordate", "podés", "usá"))


def test_severity_stays_within_range(analyst):
    out = analyst.analyze("昨日、映画を見に行きます", "")
    assert all(1 <= c.severity <= 10 for c in out)
