from jvoice.models import AudioTurn
from jvoice.asr.whisper import (
    WhisperTranscriber,
    is_model_cached,
    is_probably_silence,
)


class FakeSegment:
    def __init__(self, text, avg_logprob):
        self.text = text
        self.avg_logprob = avg_logprob


class FakeModel:
    def __init__(self, segments):
        self.segments = segments
        self.calls = []

    def transcribe(self, path, **kwargs):
        self.calls.append((path, kwargs))
        return iter(self.segments), object()


def _loud_turn():
    # Alternating large-amplitude samples: clearly not silence.
    return AudioTurn(pcm=(b"\xff\x7f\x00\x80" * 4000), sample_rate=16000)


def test_transcribe_joins_segments_and_strips_whitespace():
    model = FakeModel([FakeSegment(" 昨日、", -0.2), FakeSegment("映画を見ました ", -0.4)])
    t = WhisperTranscriber(model=model)
    result = t.transcribe(_loud_turn())
    assert result.text == "昨日、映画を見ました"


def test_transcribe_averages_segment_logprobs():
    model = FakeModel([FakeSegment("あ", -0.2), FakeSegment("い", -0.6)])
    result = WhisperTranscriber(model=model).transcribe(_loud_turn())
    assert result.avg_logprob == -0.4


def test_transcribe_forces_japanese():
    # Left to auto-detect, learner Japanese is regularly misdetected as Chinese.
    model = FakeModel([FakeSegment("はい", -0.1)])
    WhisperTranscriber(model=model).transcribe(_loud_turn())
    assert model.calls[0][1]["language"] == "ja"


def test_empty_segment_list_yields_empty_text():
    model = FakeModel([])
    result = WhisperTranscriber(model=model).transcribe(_loud_turn())
    assert result.text == ""
    assert result.avg_logprob == 0.0


def test_silence_detected_for_near_zero_audio():
    assert is_probably_silence(AudioTurn(pcm=b"\x00\x00" * 8000, sample_rate=16000))


def test_silence_not_detected_for_loud_audio():
    assert not is_probably_silence(_loud_turn())


def test_very_short_recording_counts_as_silence():
    # A stray double-tap on SPACE produces a few milliseconds of audio.
    assert is_probably_silence(AudioTurn(pcm=b"\xff\x7f" * 10, sample_rate=16000))


def test_model_reported_cached_when_a_snapshot_exists(tmp_path, monkeypatch):
    monkeypatch.setenv("HF_HUB_CACHE", str(tmp_path))
    snapshot = tmp_path / "models--Systran--faster-whisper-small" / "snapshots" / "abc"
    snapshot.mkdir(parents=True)
    (snapshot / "model.bin").write_bytes(b"x")
    assert is_model_cached("small") is True


def test_model_reported_uncached_when_the_cache_is_empty(tmp_path, monkeypatch):
    monkeypatch.setenv("HF_HUB_CACHE", str(tmp_path))
    assert is_model_cached("small") is False


def test_empty_snapshot_directory_does_not_count_as_cached(tmp_path, monkeypatch):
    # An interrupted download leaves the directory tree without the weights.
    monkeypatch.setenv("HF_HUB_CACHE", str(tmp_path))
    (tmp_path / "models--Systran--faster-whisper-small" / "snapshots").mkdir(
        parents=True)
    assert is_model_cached("small") is False
