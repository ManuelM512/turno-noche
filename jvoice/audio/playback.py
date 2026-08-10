"""Audio playback for synthesized tutor replies."""
from __future__ import annotations

import io
import wave


def play_wav(data: bytes) -> None:
    import numpy as np
    import sounddevice as sd

    with wave.open(io.BytesIO(data), "rb") as w:
        frames = w.readframes(w.getnframes())
        rate = w.getframerate()
        channels = w.getnchannels()
    audio = np.frombuffer(frames, dtype=np.int16)
    if channels > 1:
        audio = audio.reshape(-1, channels)
    sd.play(audio, rate)
    sd.wait()
