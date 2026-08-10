"""Generates the tutor's spoken reply."""
from __future__ import annotations

from jvoice.brain.prompts import conversation_system_prompt
from jvoice.text import split_readings


class ReplyGenerator:
    def __init__(self, gemini, level: str = "N4", topic: str | None = None) -> None:
        self.gemini = gemini
        self.level = level
        self.topic = topic

    def reply(self, history_text: str, learner_text: str) -> tuple[str, str]:
        """Return (display_text, speech_text) for the tutor's next turn."""
        contents = (
            f"{history_text}\n学習者: {learner_text}\n先生:"
            if history_text
            else f"学習者: {learner_text}\n先生:"
        )
        raw = self.gemini.generate(
            system=conversation_system_prompt(self.level, self.topic),
            contents=contents,
        )
        return split_readings(raw.strip())


TRANSLATE_SYSTEM = (
    "Traducí la frase japonesa al español rioplatense (Uruguay), con voseo. "
    "Devolvé solo la traducción, sin explicaciones ni comillas."
)


def translate_to_spanish(gemini, japanese_text: str) -> str:
    """On-demand translation for the [T] key.

    Deliberately a separate call, not part of the reply: automatic translation
    removes the comprehension work the tool exists to create.
    """
    return gemini.generate(system=TRANSLATE_SYSTEM, contents=japanese_text).strip()
