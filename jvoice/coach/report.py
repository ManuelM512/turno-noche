"""End-of-session report.

Recurring errors lead: four missed に/で in one session is the diagnosis, the
twelve one-off slips are not. All learner-facing copy is Rioplatense Spanish.
"""
from __future__ import annotations

import json
from collections import Counter
from dataclasses import asdict
from pathlib import Path

from jvoice.models import SessionLog

MIN_OCCURRENCES = 2

KIND_LABELS = {
    "grammar": "gramática",
    "naturalness": "naturalidad",
    "pronunciation": "pronunciación",
}


def _kind_label(kind: str) -> str:
    return KIND_LABELS.get(kind, kind)


def recurring_errors(log: SessionLog) -> list[tuple[str, int]]:
    """Group corrections by the pattern the analyst named.

    Counting `corrected` looked equivalent and was not: it holds the fixed
    phrase, so four separate に errors produced four distinct strings, each
    seen once, and this section — the diagnosis the report exists for — never
    rendered. Corrections with no pattern are left out rather than lumped
    together under "".
    """
    counts = Counter(
        c.pattern for turn in log.turns for c in turn.corrections if c.pattern
    )
    return [(form, n) for form, n in counts.most_common() if n >= MIN_OCCURRENCES]


def render_report(log: SessionLog) -> str:
    all_corrections = [c for turn in log.turns for c in turn.corrections]
    stamp = log.started_at.strftime("%Y-%m-%d %H:%M")

    lines = [
        f"# Sesión del {stamp}",
        "",
        f"- Modo: **{log.mode}**",
        f"- Turnos: **{len(log.turns)}**",
        f"- Correcciones: **{len(all_corrections)}**",
        f"- Modelo: `{log.model}`",
        "",
    ]

    if not all_corrections:
        lines += ["Sesión sin correcciones.", ""]
    else:
        recurring = recurring_errors(log)
        if recurring:
            lines += ["## Errores que repetiste", "",
                      "Esto es lo importante. Lo de abajo son casos sueltos.", ""]
            lines += [f"- **{form}** — {n} veces" for form, n in recurring]
            lines.append("")

        lines += ["## Todas las correcciones", ""]
        for c in sorted(all_corrections, key=lambda c: -c.severity):
            lines += [
                f"### {c.corrected}  ·  severidad {c.severity}/10  ·  {_kind_label(c.kind)}",
                "",
                f"- Dijiste: {c.original}",
                f"- Mejor: {c.corrected}",
                f"- {c.explanation}",
                "",
            ]

    vocab = sorted({turn.tutor_text for turn in log.turns if turn.tutor_text})
    if vocab:
        lines += ["## Lo que dijo el profesor", ""]
        lines += [f"- {line}" for line in vocab]
        lines.append("")

    return "\n".join(lines)


def save_session(log: SessionLog, sessions_dir: Path) -> tuple[Path, Path]:
    sessions_dir.mkdir(parents=True, exist_ok=True)
    stem = log.started_at.strftime("%Y-%m-%d-%H%M%S")

    payload = {
        "mode": log.mode,
        "model": log.model,
        "started_at": log.started_at.isoformat(),
        "turns": [
            {
                "learner_text": t.learner_text,
                "tutor_text": t.tutor_text,
                "timestamp": t.timestamp.isoformat(),
                "audio_path": str(t.audio_path) if t.audio_path else None,
                "corrections": [asdict(c) for c in t.corrections],
            }
            for t in log.turns
        ],
    }

    json_path = sessions_dir / f"{stem}.json"
    md_path = sessions_dir / f"{stem}.md"
    json_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2),
                         encoding="utf-8")
    md_path.write_text(render_report(log), encoding="utf-8")
    return json_path, md_path
