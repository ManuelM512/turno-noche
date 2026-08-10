"""Core data types shared across the tutor.

Every correction source produces `Correction`, whatever its origin. That
uniformity is what lets the pronunciation analyser land later without the
report or the CLI changing.
"""
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

VALID_KINDS = frozenset({"grammar", "naturalness", "pronunciation"})


@dataclass(frozen=True)
class AudioTurn:
    """One recorded learner utterance: 16-bit mono PCM."""

    pcm: bytes
    sample_rate: int
    path: Path | None = None

    @property
    def duration_seconds(self) -> float:
        return len(self.pcm) / 2 / self.sample_rate


@dataclass(frozen=True)
class Transcript:
    text: str
    avg_logprob: float
    audio: AudioTurn


@dataclass(frozen=True)
class Correction:
    kind: str
    original: str
    corrected: str
    explanation: str
    severity: int
    recast: str | None = None

    def __post_init__(self) -> None:
        if self.kind not in VALID_KINDS:
            raise ValueError(f"unknown correction kind: {self.kind!r}")
        if not 1 <= self.severity <= 10:
            raise ValueError(f"severity must be 1-10, got {self.severity}")


@dataclass(frozen=True)
class Mora:
    text: str
    consonant: str | None
    vowel: str


@dataclass(frozen=True)
class AccentPhrase:
    moras: tuple[Mora, ...]
    accent: int
    """1-based index of the accent nucleus; equals len(moras) or 0 for heiban."""


@dataclass(frozen=True)
class ReferenceProsody:
    phrases: tuple[AccentPhrase, ...]

    @property
    def kana(self) -> str:
        return "".join(m.text for p in self.phrases for m in p.moras)


@dataclass
class Turn:
    learner_text: str
    tutor_text: str
    corrections: list[Correction] = field(default_factory=list)
    audio_path: Path | None = None
    timestamp: datetime = field(default_factory=datetime.now)


@dataclass
class SessionLog:
    mode: str
    model: str
    started_at: datetime = field(default_factory=datetime.now)
    turns: list[Turn] = field(default_factory=list)
