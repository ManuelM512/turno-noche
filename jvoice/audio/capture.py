"""Microphone capture.

Press-to-start / press-to-stop, not hold-to-talk: a terminal receives no
key-up event, so hold-to-talk cannot be implemented outside a GUI.

sounddevice is injected via stream_factory so the accumulation logic is
testable without a microphone.
"""
from __future__ import annotations

import io
import time
import wave
from collections.abc import Callable

from jvoice.models import AudioTurn

SAMPLE_RATE = 16000  # what Whisper expects


def _sounddevice_stream(callback, sample_rate):
    import sounddevice as sd

    def _cb(indata, frames, time_info, status):
        callback(bytes(indata))

    return sd.RawInputStream(
        samplerate=sample_rate, channels=1, dtype="int16", callback=_cb
    )


class Recorder:
    def __init__(self, sample_rate: int = SAMPLE_RATE, stream_factory=None) -> None:
        self.sample_rate = sample_rate
        self.stream_factory = stream_factory or _sounddevice_stream

    def record_until(self, stop_predicate: Callable[[], bool]) -> AudioTurn:
        """Record until stop_predicate() returns True."""
        chunks: list[bytes] = []
        stream = self.stream_factory(chunks.append, self.sample_rate)
        with stream:
            while not stop_predicate():
                time.sleep(0.01)
        return AudioTurn(pcm=b"".join(chunks), sample_rate=self.sample_rate)


def pcm_to_wav(pcm: bytes, sample_rate: int) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sample_rate)
        w.writeframes(pcm)
    return buf.getvalue()


def list_input_devices() -> list[str]:
    import sounddevice as sd

    return [
        f"{i}: {d['name']}"
        for i, d in enumerate(sd.query_devices())
        if d["max_input_channels"] > 0
    ]
