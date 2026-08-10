"""Pronunciation analysis.

Deliberately a stub. The interface exists now so the CLI and report consume
`list[Correction]` from day one; the analyser lands in its own plan once the
conversation tool is in real use and there is recorded learner audio to tune
thresholds against.

See the spec's "Pronunciation module (phase 2)" section for the design:
segmental accuracy via an LM-free CTC pass, pitch accent via F0 compared to
VOICEVOX reference prosody, with Rioplatense-specific targeting.
"""
from __future__ import annotations

from jvoice.models import AudioTurn, Correction, ReferenceProsody


class PronunciationAnalyzer:
    def analyze(
        self, audio: AudioTurn, reference: ReferenceProsody
    ) -> list[Correction]:
        return []
