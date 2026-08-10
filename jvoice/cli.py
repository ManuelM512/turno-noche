"""Terminal loop.

The testable parts live in run_turn, submit_turn, opening_turn and
finish_session. What remains is key handling and the loop that drives them,
which cannot be exercised without a microphone and a keyboard.
"""
from __future__ import annotations

import sys
import time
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
    voicevox_warned: bool = False
    """True once the learner has been told the engine is unavailable.
    Preflight already says so at startup, so main() pre-sets it in that case."""


@dataclass
class TurnResult:
    display_text: str
    speech_text: str
    corrections: list[Correction] = field(default_factory=list)
    spoken_recasts: list[str] = field(default_factory=list)


EMPTY_REPLY_NOTE = (
    "  (el modelo no devolvió nada esta vez — puede que haya filtrado la "
    "respuesta. Decilo otra vez y seguimos.)"
)


def run_turn(deps: Deps, session: Session, learner_text: str) -> TurnResult:
    """One full exchange: analyse (professor only), reply, speak, log.

    The analyst and the reply are independent, so they run concurrently and
    the analysis costs no extra latency. Total request count is unchanged, so
    this adds no rate-limit pressure — only overlap.
    """
    history = session.transcript_for_prompt()
    analysing = deps.config.mode == "professor" and deps.analyst is not None

    pool = ThreadPoolExecutor(max_workers=2)
    try:
        analyst_future = (
            pool.submit(deps.analyst.analyze, learner_text, history)
            if analysing else None
        )
        reply_future = pool.submit(deps.reply_generator.reply, history, learner_text)

        try:
            display, speech = reply_future.result()
        except BaseException:
            # The reply is what matters. If it fails fast, the learner must
            # hear about it now, not after the analyst finishes its ~14 s of
            # rate-limit backoff -- which is what `with ThreadPoolExecutor`
            # used to impose by joining every worker on the way out.
            if analyst_future is not None:
                analyst_future.cancel()
            raise

        corrections: list[Correction] = []
        if analyst_future is not None:
            try:
                corrections = analyst_future.result()
            except Exception as exc:
                # A failed analysis must never take the conversation down.
                print(f"  (sin correcciones este turno: {exc})", file=sys.stderr)
    finally:
        pool.shutdown(wait=False)

    reply_text = display
    recasts = [
        c.recast for c in corrections
        if c.recast and c.severity >= deps.config.recast_threshold
    ]

    if recasts:
        prefix = " ".join(recasts)
        display = f"{prefix} {display}"
        speech = f"{prefix} {speech}"

    speak(deps, speech)
    # The recast belongs to this turn only. Storing the prefixed string would
    # feed corrections back into the conversation history and list them under
    # "lo que dijo el profesor" in the report.
    session.add_turn(learner_text, reply_text, corrections)
    if not reply_text.strip():
        print(EMPTY_REPLY_NOTE)
    return TurnResult(display, speech, corrections, recasts)


def _wait_for_key(valid: str) -> str:
    """Block until one of `valid` is pressed. Returns the lowercased key."""
    import msvcrt

    while True:
        if msvcrt.kbhit():
            key = msvcrt.getwch().lower()
            if key in valid:
                return key
        # This is where the app sits while the learner reads and thinks, i.e.
        # most of a session. Without the sleep it pins a core the whole time.
        time.sleep(0.01)


VOICEVOX_LOST_NOTE = (
    "  (se cayó el motor de voz: seguimos solo con texto. Fijate si VOICEVOX "
    "o AivisSpeech sigue abierto.)"
)


def speak(deps: Deps, text: str) -> None:
    """Synthesize and play, degrading to text-only if the engine is gone."""
    if not text:
        return
    if not deps.voicevox.is_available():
        # Once, not every turn: a tutor that went mute for no stated reason
        # reads as a broken tool, but a warning per turn is just noise.
        if not deps.voicevox_warned:
            deps.voicevox_warned = True
            print(VOICEVOX_LOST_NOTE, file=sys.stderr)
        return
    try:
        play_wav(deps.voicevox.synthesize(text))
    except Exception as exc:
        print(f"  (sin audio: {exc})", file=sys.stderr)


def opening_turn(deps: Deps, session: Session) -> TurnResult:
    """Let the tutor speak first, so the session does not open in silence.

    Recorded like any other turn so it enters the conversation history. A
    failure here is not worth refusing to start over: the learner can simply
    open the conversation themselves.
    """
    try:
        display, speech = deps.reply_generator.opening()
    except Exception as exc:
        print(f"  (no salió la apertura: {exc}. Arrancá vos.)\n", file=sys.stderr)
        return TurnResult("", "")

    if not display.strip():
        return TurnResult("", "")

    speak(deps, speech)
    session.add_turn("", display, [])
    print(f"  せんせい ▸ {display}\n")
    return TurnResult(display, speech)


TURN_PRESERVED_NOTE = (
    "  Tu frase quedó guardada. Apretá [E] para reenviarla tal cual, "
    "no hace falta que la digas de nuevo."
)


def submit_turn(deps: Deps, session: Session,
                learner_text: str) -> tuple[TurnResult | None, str]:
    """Run one turn, returning (result, pending_text).

    On a rate limit the learner's transcript comes back as `pending` instead
    of being dropped: composing an N4 sentence is the expensive part of the
    turn, and making them say it again because Gemini was busy is the failure
    the spec's "the learner's turn is preserved" rules out.
    """
    try:
        return run_turn(deps, session, learner_text), ""
    except RateLimited as exc:
        print(f"  {exc}")
        print(f"{TURN_PRESERVED_NOTE}\n")
        return None, learner_text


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
    last = opening_turn(deps, session)
    pending = ""

    while True:
        if pending:
            print(f"  Sin enviar: {pending}")
            print("  [E] reenviar   [ESPACIO] hablar   [T] traducción   "
                  "[R] repetir   [Q] salir")
            key = _wait_for_key(" etrq")
        else:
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

        if key == "e":
            learner_text = pending
        else:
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
            learner_text = transcript.text

        print(f"  あなた ▸ {learner_text}")
        result, pending = submit_turn(deps, session, learner_text)
        if result is None:
            continue
        last = result
        if last.display_text:
            print(f"  せんせい ▸ {last.display_text}\n")


def main(argv: list[str] | None = None) -> int:
    config = parse_args(sys.argv[1:] if argv is None else argv)
    voicevox = VoicevoxClient(config.voicevox_url, config.speaker_id)
    gemini = GeminiClient(config.api_key or "", config.model)

    print("Verificando...")
    fatal = False
    voicevox_down = False
    for check in run_preflight(config, voicevox, gemini, list_input_devices):
        mark = "OK " if check.ok else ("!! " if check.fatal else " * ")
        print(f"  {mark}{check.message}")
        fatal = fatal or (check.fatal and not check.ok)
        voicevox_down = voicevox_down or (check.name == "voicevox" and not check.ok)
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
        # Preflight already reported it; no need to say it again on turn one.
        voicevox_warned=voicevox_down,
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
