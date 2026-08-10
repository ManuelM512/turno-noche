"""Local speech-to-text via faster-whisper.

Note for the future pronunciation module: Whisper has an internal language
model that silently repairs learner mispronunciations into correct Japanese.
It is the right tool for "what did they mean" and the wrong tool for "what did
they actually say".
"""
from __future__ import annotations

import tempfile
from pathlib import Path

from jvoice.audio.capture import pcm_to_wav
from jvoice.models import AudioTurn, Transcript

MIN_DURATION_SECONDS = 0.3
SILENCE_RMS_THRESHOLD = 300  # int16 units


def is_probably_silence(turn: AudioTurn) -> bool:
    """True if the recording is too short or too quiet to be a real utterance."""
    if turn.duration_seconds < MIN_DURATION_SECONDS:
        return True
    import numpy as np

    samples = np.frombuffer(turn.pcm, dtype=np.int16).astype(np.float64)
    if samples.size == 0:
        return True
    rms = float(np.sqrt((samples**2).mean()))
    return rms < SILENCE_RMS_THRESHOLD


class WhisperTranscriber:
    def __init__(self, model_name: str = "small", model=None) -> None:
        self._model = model
        self._model_name = model_name

    @property
    def model(self):
        if self._model is None:
            from faster_whisper import WhisperModel

            self._model = WhisperModel(
                self._model_name, device="cpu", compute_type="int8"
            )
        return self._model

    def transcribe(self, turn: AudioTurn) -> Transcript:
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
            f.write(pcm_to_wav(turn.pcm, turn.sample_rate))
            path = Path(f.name)
        try:
            segments, _info = self.model.transcribe(
                str(path), language="ja", beam_size=5
            )
            segments = list(segments)
        finally:
            path.unlink(missing_ok=True)

        text = "".join(s.text for s in segments).strip()
        avg = (
            sum(s.avg_logprob for s in segments) / len(segments) if segments else 0.0
        )
        return Transcript(text=text, avg_logprob=avg, audio=turn)
