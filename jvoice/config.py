"""Runtime configuration.

The Gemini model id is a default, not an assumption: model names change, so
preflight verifies the configured one actually exists.
"""
import argparse
import os
from dataclasses import dataclass
from pathlib import Path

DEFAULT_MODEL = "gemini-3.6-flash"
DEFAULT_VOICEVOX_URL = "http://127.0.0.1:50021"


@dataclass(frozen=True)
class Config:
    mode: str
    api_key: str | None
    model: str = DEFAULT_MODEL
    recast_threshold: int = 8
    voicevox_url: str = DEFAULT_VOICEVOX_URL
    speaker_id: int = 3
    whisper_model: str = "small"
    level: str = "N4"
    topic: str | None = None
    sessions_dir: Path = Path("sessions")


def parse_args(argv: list[str], env: dict[str, str] | None = None) -> Config:
    env = os.environ if env is None else env
    p = argparse.ArgumentParser(prog="jvoice",
                                description="Práctica de japonés hablado.")
    p.add_argument("--mode", required=True, choices=["partner", "professor"],
                   help="partner: sin correcciones. professor: con correcciones.")
    p.add_argument("--model", default=DEFAULT_MODEL)
    p.add_argument("--recast-threshold", type=int, default=8,
                   help="Severidad mínima (1-10) para corregir en voz alta.")
    p.add_argument("--voicevox-url", default=DEFAULT_VOICEVOX_URL)
    p.add_argument("--speaker-id", type=int, default=3)
    p.add_argument("--whisper-model", default="small")
    p.add_argument("--level", default="N4")
    p.add_argument("--topic", default=None)
    p.add_argument("--sessions-dir", type=Path, default=Path("sessions"))
    args = p.parse_args(argv)

    if not 1 <= args.recast_threshold <= 10:
        p.error("--recast-threshold debe estar entre 1 y 10")

    return Config(
        mode=args.mode,
        api_key=env.get("GEMINI_API_KEY"),
        model=args.model,
        recast_threshold=args.recast_threshold,
        voicevox_url=args.voicevox_url,
        speaker_id=args.speaker_id,
        whisper_model=args.whisper_model,
        level=args.level,
        topic=args.topic,
        sessions_dir=args.sessions_dir,
    )
