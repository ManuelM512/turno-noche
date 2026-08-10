import wave
import io
import threading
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


def test_recorder_loop_actually_iterates():
    """Prove the loop body executes: predicate must be called repeatedly, not skipped."""
    call_count = [0]

    def counting_predicate():
        call_count[0] += 1
        return call_count[0] >= 4  # False for calls 1-3, True on call 4+

    def factory(callback, sample_rate):
        return FakeStream([b"\x01\x02"], callback)

    Recorder(stream_factory=factory).record_until(counting_predicate)
    assert call_count[0] >= 4, f"predicate only called {call_count[0]} times, loop likely skipped"


def test_recorder_captures_chunks_arriving_during_loop():
    """Prove chunks appended during the loop (from a separate thread) are captured."""
    captured_chunks = []
    thread_ref = {}
    thread_done = threading.Event()

    class ThreadedFakeStream:
        def __init__(self, callback):
            self.callback = callback
            self.started = False
            self.stopped = False

        def __enter__(self):
            self.started = True

            def append_chunks_in_thread():
                # Simulate chunks arriving over time from PortAudio callback thread
                for chunk in [b"\xaa\xbb", b"\xcc\xdd", b"\xee\xff"]:
                    self.callback(chunk)
                thread_done.set()

            thread_ref["t"] = threading.Thread(target=append_chunks_in_thread)
            thread_ref["t"].start()
            return self

        def __exit__(self, *exc):
            thread_ref["t"].join()  # Ensure thread is done before exiting
            self.stopped = True
            return False

    def factory(callback, sample_rate):
        return ThreadedFakeStream(callback)

    def predicate():
        # Return True only after the background thread signals it's done
        return thread_done.is_set()

    turn = Recorder(stream_factory=factory).record_until(predicate)
    expected = b"\xaa\xbb\xcc\xdd\xee\xff"
    assert turn.pcm == expected, f"expected {expected!r}, got {turn.pcm!r}"
