"""Conversation state and context trimming."""
from __future__ import annotations

from pathlib import Path

from jvoice.config import Config
from jvoice.models import Correction, SessionLog, Turn

MAX_VERBATIM_TURNS = 12
"""Turns kept verbatim in the prompt. Free-tier token limits make this a
correctness constraint, not an optimisation."""


class Session:
    def __init__(self, config: Config) -> None:
        self.config = config
        self.log = SessionLog(mode=config.mode, model=config.model)

    def add_turn(
        self,
        learner_text: str,
        tutor_text: str,
        corrections: list[Correction],
        audio_path: Path | None = None,
    ) -> Turn:
        turn = Turn(
            learner_text=learner_text,
            tutor_text=tutor_text,
            corrections=corrections,
            audio_path=audio_path,
        )
        self.log.turns.append(turn)
        return turn

    def recent(self, n: int) -> list[Turn]:
        return self.log.turns[-n:]

    def transcript_for_prompt(self) -> str:
        # Half-turns are real: the tutor's opening has no learner line, and a
        # filtered or empty model response has no tutor line. Emitting the
        # empty half would teach the model that blank turns are acceptable.
        lines = []
        for turn in self.recent(MAX_VERBATIM_TURNS):
            if turn.learner_text:
                lines.append(f"学習者: {turn.learner_text}")
            if turn.tutor_text:
                lines.append(f"先生: {turn.tutor_text}")
        return "\n".join(lines)
