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


def run_preflight(config, voicevox, gemini, devices_fn,
                  whisper_cached_fn=None) -> list[CheckResult]:
    if whisper_cached_fn is None:
        from jvoice.asr.whisper import is_model_cached as whisper_cached_fn

    results: list[CheckResult] = []

    # Enumerating devices raises where PortAudio cannot initialise - over RDP,
    # or with no audio service. A traceback out of the check that exists to
    # prevent tracebacks is the one outcome preflight must not produce.
    try:
        devices = devices_fn()
    except Exception as exc:
        results.append(CheckResult(
            name="microphone", ok=False,
            message=f"No se pudo leer los dispositivos de audio: {exc}",
            fatal=True,
        ))
    else:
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

    # Whisper loads lazily on the first utterance, so an uncached model turns
    # the learner's first turn into a silent multi-minute download. Detection
    # is filesystem-only: warning about a download must never start one.
    try:
        cached = bool(whisper_cached_fn(config.whisper_model))
    except Exception as exc:
        cached = False
        whisper_message = f"No se pudo verificar el modelo de Whisper: {exc}"
    else:
        whisper_message = (
            "Modelo de Whisper listo." if cached else
            f"El modelo de Whisper '{config.whisper_model}' todavía no está "
            "descargado. El primer turno va a tardar varios minutos mientras "
            "se baja (cientos de MB). No se colgó: dejalo trabajar."
        )
    results.append(CheckResult(
        name="whisper", ok=cached, message=whisper_message, fatal=False,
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
