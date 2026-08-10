"""Startup checks.

Three external dependencies means a failure six minutes into a conversation is
likely unless they are verified up front. Messages are learner-facing and in
Rioplatense Spanish.
"""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class CheckResult:
    name: str
    ok: bool
    message: str
    fatal: bool


def run_preflight(config, voicevox, gemini, devices_fn) -> list[CheckResult]:
    results: list[CheckResult] = []

    devices = devices_fn()
    results.append(CheckResult(
        name="microphone",
        ok=bool(devices),
        message=(f"Micrófono detectado ({devices[0]})" if devices
                 else "No se encontró ningún micrófono de entrada."),
        fatal=not devices,
    ))

    available = voicevox.is_available()
    results.append(CheckResult(
        name="voicevox",
        ok=available,
        message=("Motor de voz conectado." if available else
                 f"No se pudo conectar a VOICEVOX en {config.voicevox_url}. "
                 "Abrí VOICEVOX o AivisSpeech. Seguimos en modo solo texto."),
        fatal=False,
    ))

    has_key = bool(config.api_key)
    results.append(CheckResult(
        name="gemini_key",
        ok=has_key,
        message=("Clave de Gemini encontrada." if has_key else
                 "Falta GEMINI_API_KEY. Conseguí una en "
                 "https://aistudio.google.com/apikey y ponela en el entorno."),
        fatal=not has_key,
    ))

    if has_key:
        try:
            models = gemini.list_models()
        except Exception as exc:
            results.append(CheckResult(
                name="model", ok=False,
                message=f"No se pudo consultar la lista de modelos: {exc}",
                fatal=True,
            ))
        else:
            ok = config.model in models
            flash = [m for m in models if "flash" in m]
            results.append(CheckResult(
                name="model", ok=ok,
                message=("Modelo disponible." if ok else
                         f"El modelo '{config.model}' no existe. "
                         f"Disponibles: {', '.join(flash) or ', '.join(models)}"),
                fatal=not ok,
            ))

    return results
