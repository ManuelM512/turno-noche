"""Produces structured corrections for a learner turn.

Runs only in professor mode. A failure here must never take the conversation
down: a malformed response yields no corrections and the chat continues.
"""
from __future__ import annotations

import json

from jvoice.brain.prompts import analyst_system_prompt
from jvoice.models import Correction

# This analyst reads text only and must never emit pronunciation
# corrections — VALID_KINDS in models.py also allows "pronunciation" for
# the future pronunciation module, but that kind is not legitimate here.
ANALYST_KINDS = frozenset({"grammar", "naturalness"})

CORRECTION_SCHEMA = {
    "type": "array",
    "items": {
        "type": "object",
        "properties": {
            "kind": {"type": "string", "enum": ["grammar", "naturalness"]},
            "original": {"type": "string"},
            "corrected": {"type": "string"},
            "explanation": {"type": "string"},
            "severity": {"type": "integer"},
            "recast": {"type": "string", "nullable": True},
            "pattern": {"type": "string"},
        },
        "required": ["kind", "original", "corrected", "explanation", "severity",
                     "pattern"],
    },
}


class Analyst:
    def __init__(self, gemini, level: str = "N4", recast_threshold: int = 8) -> None:
        self.gemini = gemini
        self.level = level
        # The prompt must agree with the CLI's filter, or a lowered threshold
        # changes nothing: the model would keep withholding the recast.
        self.recast_threshold = recast_threshold

    def analyze(self, learner_text: str, history_text: str) -> list[Correction]:
        contents = (
            f"Contexto de la conversación:\n{history_text}\n\n"
            f"Frase del alumno: {learner_text}"
            if history_text
            else f"Frase del alumno: {learner_text}"
        )
        raw = self.gemini.generate(
            system=analyst_system_prompt(self.level, self.recast_threshold),
            contents=contents,
            schema=CORRECTION_SCHEMA,
        )
        return self._parse(raw)

    @staticmethod
    def _parse(raw: str) -> list[Correction]:
        try:
            items = json.loads(raw)
        except (json.JSONDecodeError, TypeError):
            return []
        if not isinstance(items, list):
            return []

        out: list[Correction] = []
        for item in items:
            if not isinstance(item, dict):
                continue
            kind = item.get("kind")
            if not isinstance(kind, str) or kind not in ANALYST_KINDS:
                continue
            try:
                severity = int(item["severity"])
            except (KeyError, TypeError, ValueError):
                continue
            severity = max(1, min(10, severity))
            # A non-string recast is dropped, not stringified: str(["a","b"])
            # would put the literal text "['a', 'b']" into the tutor's mouth.
            raw_recast = item.get("recast")
            recast = (raw_recast.strip() or None
                      if isinstance(raw_recast, str) else None)
            raw_pattern = item.get("pattern")
            pattern = raw_pattern.strip() if isinstance(raw_pattern, str) else ""
            try:
                out.append(Correction(
                    kind=kind,
                    original=str(item["original"]),
                    corrected=str(item["corrected"]),
                    explanation=str(item["explanation"]),
                    severity=severity,
                    recast=recast,
                    pattern=pattern,
                ))
            except (KeyError, ValueError):
                continue
        return out
