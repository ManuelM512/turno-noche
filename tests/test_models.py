import pytest
from jvoice.models import (
    AudioTurn, Transcript, Correction, Mora, AccentPhrase, ReferenceProsody,
)


def test_correction_accepts_valid_severity():
    c = Correction(
        kind="grammar",
        original="映画を見に行きます",
        corrected="映画を見に行きました",
        explanation="Estabas hablando de ayer, asi que va en pasado.",
        severity=6,
    )
    assert c.severity == 6
    assert c.recast is None


def test_correction_rejects_severity_outside_1_to_10():
    with pytest.raises(ValueError):
        Correction("grammar", "a", "b", "c", severity=0)
    with pytest.raises(ValueError):
        Correction("grammar", "a", "b", "c", severity=11)


def test_correction_rejects_unknown_kind():
    with pytest.raises(ValueError):
        Correction("spelling", "a", "b", "c", severity=5)


def test_reference_prosody_kana_joins_moras_across_phrases():
    p = ReferenceProsody(phrases=(
        AccentPhrase(moras=(Mora("こ", "k", "o"), Mora("れ", "r", "e")), accent=1),
        AccentPhrase(moras=(Mora("は", "h", "a"),), accent=1),
    ))
    assert p.kana == "これは"


def test_audio_turn_duration_seconds():
    # 16-bit mono at 16 kHz: 32000 bytes == 1 second
    turn = AudioTurn(pcm=b"\x00" * 32000, sample_rate=16000)
    assert turn.duration_seconds == pytest.approx(1.0)
