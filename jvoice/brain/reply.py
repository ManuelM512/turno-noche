"""Generates the tutor's spoken reply."""
from __future__ import annotations

from jvoice.brain.prompts import conversation_system_prompt
from jvoice.text import split_readings


OPENING_WITH_TOPIC = "「{topic}」について、あなたから会話を始めてください。\n先生:"
OPENING_FREE = "話題をあなたが選んで、あなたから会話を始めてください。\n先生:"


class ReplyGenerator:
    def __init__(self, gemini, level: str = "N4", topic: str | None = None) -> None:
        self.gemini = gemini
        self.level = level
        self.topic = topic

    def opening(self) -> tuple[str, str]:
        """The tutor's first turn, before the learner has said anything.

        The conversation prompt already tells the model to start from the
        topic, but nothing ever asked it to; the session opened in silence and
        the learner had to invent the first sentence. This asks.
        """
        contents = (OPENING_WITH_TOPIC.format(topic=self.topic) if self.topic
                    else OPENING_FREE)
        raw = self.gemini.generate(
            system=conversation_system_prompt(self.level, self.topic),
            contents=contents,
        )
        return split_readings((raw or "").strip())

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
        # `raw` is "" when the model returned no text at all; the caller
        # decides what to tell the learner rather than crashing here.
        return split_readings((raw or "").strip())


TRANSLATE_SYSTEM = (
    "Traducí la frase japonesa al español rioplatense (Uruguay), con voseo. "
    "Devolvé solo la traducción, sin explicaciones ni comillas."
)


def translate_to_spanish(gemini, japanese_text: str) -> str:
    """On-demand translation for the [T] key.

    Deliberately a separate call, not part of the reply: automatic translation
    removes the comprehension work the tool exists to create.
    """
    return (gemini.generate(system=TRANSLATE_SYSTEM,
                            contents=japanese_text) or "").strip()
