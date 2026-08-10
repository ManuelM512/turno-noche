import wave
import io
from jvoice.audio.capture import Recorder, pcm_to_wav


class FakeStream:
    """Feeds a fixed list of PCM chunks to the recorder's callback."""

    def __init__(self, chunks, callback):
        self.chunks = chunks
        self.callback = callback
        self.started = False
        self.stopped = False

    def __enter__(self):
        self.started = True
        for chunk in self.chunks:
            self.callback(chunk)
        return self

    def __exit__(self, *exc):
        self.stopped = True
        return False


def test_recorder_accumulates_chunks_into_one_audio_turn():
    chunks = [b"\x01\x02" * 100, b"\x03\x04" * 100]

    def factory(callback, sample_rate):
        return FakeStream(chunks, callback)

    recorder = Recorder(sample_rate=16000, stream_factory=factory)
    turn = recorder.record_until(lambda: True)
    assert turn.pcm == chunks[0] + chunks[1]
    assert turn.sample_rate == 16000


def test_recorder_closes_the_stream():
    stream_ref = {}

    def factory(callback, sample_rate):
        stream_ref["s"] = FakeStream([b"\x00\x00"], callback)
        return stream_ref["s"]

    Recorder(stream_factory=factory).record_until(lambda: True)
    assert stream_ref["s"].stopped is True


def test_pcm_to_wav_produces_a_readable_wave_file():
    pcm = b"\x00\x01" * 1600
    data = pcm_to_wav(pcm, sample_rate=16000)
    with wave.open(io.BytesIO(data), "rb") as w:
        assert w.getnchannels() == 1
        assert w.getsampwidth() == 2
        assert w.getframerate() == 16000
        assert w.readframes(w.getnframes()) == pcm


def test_empty_recording_still_produces_valid_wav():
    data = pcm_to_wav(b"", sample_rate=16000)
    with wave.open(io.BytesIO(data), "rb") as w:
        assert w.getnframes() == 0
