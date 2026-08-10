"""Terminal loop.

Everything testable lives in run_turn. What remains here is key handling and
the outer loop, which cannot be tested without a microphone and a keyboard.
"""
from __future__ import annotations

import sys
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field

from jvoice.audio.capture import Recorder, list_input_devices
from jvoice.audio.playback import play_wav
from jvoice.asr.whisper import WhisperTranscriber, is_probably_silence
from jvoice.brain.analyst import Analyst
from jvoice.brain.gemini import GeminiClient, RateLimited
from jvoice.brain.reply import ReplyGenerator, translate_to_spanish
from jvoice.coach.report import recurring_errors, save_session
from jvoice.config import Config, parse_args
from jvoice.models import Correction
from jvoice.preflight import run_preflight
from jvoice.session import Session
from jvoice.speech.voicevox import VoicevoxClient


@dataclass
class Deps:
    config: Config
    reply_generator: object
    voicevox: object
    analyst: object | None = None


@dataclass
class TurnResult:
    display_text: str
    speech_text: str
    corrections: list[Correction] = field(default_factory=list)
    spoken_recasts: list[str] = field(default_factory=list)


def run_turn(deps: Deps, session: Session, learner_text: str) -> TurnResult:
    """One full exchange: analyse (professor only), reply, speak, log.

    The analyst and the reply are independent, so they run concurrently and
    the analysis costs no extra latency. Total request count is unchanged, so
    this adds no rate-limit pressure — only overlap.
    """
    history = session.transcript_for_prompt()
    analysing = deps.config.mode == "professor" and deps.analyst is not None

    with ThreadPoolExecutor(max_workers=2) as pool:
        analyst_future = (
            pool.submit(deps.analyst.analyze, learner_text, history)
            if analysing else None
        )
        reply_future = pool.submit(deps.reply_generator.reply, history, learner_text)

        display, speech = reply_future.result()
        corrections: list[Correction] = []
        if analyst_future is not None:
            try:
                corrections = analyst_future.result()
            except Exception as exc:
                # A failed analysis must never take the conversation down.
                print(f"  (sin correcciones este turno: {exc})", file=sys.stderr)

    recasts = [
        c.recast for c in corrections
        if c.recast and c.severity >= deps.config.recast_threshold
    ]

    if recasts:
        prefix = " ".join(recasts)
        display = f"{prefix} {display}"
        speech = f"{prefix} {speech}"

    speak(deps, speech)
    session.add_turn(learner_text, display, corrections)
    return TurnResult(display, speech, corrections, recasts)


def _wait_for_key(valid: str) -> str:
    """Block until one of `valid` is pressed. Returns the lowercased key."""
    import msvcrt

    while True:
        if msvcrt.kbhit():
            key = msvcrt.getwch().lower()
            if key in valid:
                return key


def speak(deps: Deps, text: str) -> None:
    """Synthesize and play, degrading silently if the engine is unavailable."""
    if not text or not deps.voicevox.is_available():
        return
    try:
        play_wav(deps.voicevox.synthesize(text))
    except Exception as exc:
        print(f"  (sin audio: {exc})", file=sys.stderr)


def finish_session(session: Session, config: Config) -> None:
    """Write the record and print the summary.

    This runs on EVERY exit path, including an unexpected exception: the
    written session is the tool's whole deliverable, and losing forty turns
    of practice to a dropped connection is worse than the connection drop.
    A failure to save is reported but never re-raised, so it cannot mask the
    error that brought us here.
    """
    if not session.log.turns:
        return
    try:
        _json_path, md_path = save_session(session.log, config.sessions_dir)
    except Exception as exc:
        print(f"\n  No se pudo guardar la sesión: {exc}", file=sys.stderr)
        return

    recurring = recurring_errors(session.log)
    if recurring:
        print("\n  Errores que repetiste:")
        for form, n in recurring[:5]:
            print(f"    {form} — {n} veces")
    print(f"\n  Informe: {md_path}")


def _conversation_loop(deps: Deps, session: Session, gemini,
                       recorder, transcriber) -> None:
    """The key-driven loop. Untestable here: it needs a keyboard and a mic."""
    last = TurnResult("", "")

    while True:
        print("  [ESPACIO] hablar   [T] traducción   [R] repetir   [Q] salir")
        key = _wait_for_key(" trq")

        if key == "q":
            return
        if key == "r":
            speak(deps, last.speech_text)
            continue
        if key == "t":
            if last.display_text:
                try:
                    print(f"  ▸ {translate_to_spanish(gemini, last.speech_text)}\n")
                except RateLimited as exc:
                    print(f"  {exc}\n")
            continue

        print("  ● grabando... [ESPACIO] para enviar")
        pressed = {"stop": False}

        def stop() -> bool:
            import msvcrt
            if msvcrt.kbhit() and msvcrt.getwch() == " ":
                pressed["stop"] = True
            return pressed["stop"]

        turn = recorder.record_until(stop)
        if is_probably_silence(turn):
            print("  すみません、もう一度。\n")
            continue

        transcript = transcriber.transcribe(turn)
        if not transcript.text:
            print("  すみません、もう一度。\n")
            continue

        print(f"  あなた ▸ {transcript.text}")
        try:
            last = run_turn(deps, session, transcript.text)
        except RateLimited as exc:
            print(f"  {exc}\n")
            continue
        print(f"  せんせい ▸ {last.display_text}\n")


def main(argv: list[str] | None = None) -> int:
    config = parse_args(sys.argv[1:] if argv is None else argv)
    voicevox = VoicevoxClient(config.voicevox_url, config.speaker_id)
    gemini = GeminiClient(config.api_key or "", config.model)

    print("Verificando...")
    fatal = False
    for check in run_preflight(config, voicevox, gemini, list_input_devices):
        mark = "OK " if check.ok else ("!! " if check.fatal else " * ")
        print(f"  {mark}{check.message}")
        fatal = fatal or (check.fatal and not check.ok)
    if fatal:
        print("\nNo se puede seguir. Arreglá lo de arriba y probá de nuevo.")
        return 1

    session = Session(config)
    deps = Deps(
        config=config,
        reply_generator=ReplyGenerator(gemini, config.level, config.topic),
        voicevox=voicevox,
        analyst=(Analyst(gemini, config.level, config.recast_threshold)
                 if config.mode == "professor" else None),
    )
    recorder = Recorder()
    transcriber = WhisperTranscriber(config.whisper_model)

    print(f"\nModo: {config.mode}. ESPACIO graba, ESPACIO otra vez envía.\n")

    # [Q] and Ctrl+C are normal exits. Anything else is a bug or a dropped
    # connection -- and the session still has to reach disk, so the save lives
    # in `finally` rather than after the try block.
    failure: BaseException | None = None
    try:
        _conversation_loop(deps, session, gemini, recorder, transcriber)
    except KeyboardInterrupt:
        pass
    except Exception as exc:
        failure = exc
    finally:
        finish_session(session, config)

    if failure is not None:
        print(f"\n  Se cortó por un error inesperado: {failure}", file=sys.stderr)
        print("  La sesión quedó guardada igual, no perdiste nada.",
              file=sys.stderr)
        return 1

    print("\nじゃあ、またね。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
