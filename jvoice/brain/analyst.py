"""Produces structured corrections for a learner turn.

Runs only in professor mode. A failure here must never take the conversation
down: a malformed response yields no corrections and the chat continues.
"""
from __future__ import annotations

import json

from jvoice.brain.prompts import ANALYST_SYSTEM
from jvoice.models import VALID_KINDS, Correction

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
        },
        "required": ["kind", "original", "corrected", "explanation", "severity"],
    },
}


class Analyst:
    def __init__(self, gemini, level: str = "N4") -> None:
        self.gemini = gemini
        self.level = level

    def analyze(self, learner_text: str, history_text: str) -> list[Correction]:
        contents = (
            f"Contexto de la conversación:\n{history_text}\n\n"
            f"Frase del alumno: {learner_text}"
            if history_text
            else f"Frase del alumno: {learner_text}"
        )
        raw = self.gemini.generate(
            system=ANALYST_SYSTEM.format(level=self.level),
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
            if item.get("kind") not in VALID_KINDS:
                continue
            try:
                severity = int(item["severity"])
            except (KeyError, TypeError, ValueError):
                continue
            severity = max(1, min(10, severity))
            try:
                out.append(Correction(
                    kind=item["kind"],
                    original=str(item["original"]),
                    corrected=str(item["corrected"]),
                    explanation=str(item["explanation"]),
                    severity=severity,
                    recast=item.get("recast") or None,
                ))
            except (KeyError, ValueError):
                continue
        return out
