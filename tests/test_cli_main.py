"""Exit paths of main(): the session record must survive all of them.

The loop itself needs a keyboard and a microphone, so it is stubbed out and
only the surrounding structure -- save, summary, exit code -- is exercised.
"""
import pytest

from jvoice import cli
from jvoice.config import parse_args
from jvoice.models import Correction
from jvoice.preflight import CheckResult
from jvoice.session import Session
from tests.fakes import FakeGemini, FakeVoicevox


@pytest.fixture
def stub_startup(monkeypatch):
    """Neuter everything main() touches before the loop."""
    monkeypatch.setattr(cli, "run_preflight",
                        lambda *a, **k: [])
    monkeypatch.setattr(cli, "VoicevoxClient", lambda *a, **k: FakeVoicevox())
    monkeypatch.setattr(cli, "GeminiClient",
                        lambda *a, **k: FakeGemini(["はい、そうですね。"]))
    monkeypatch.setattr(cli, "Recorder", lambda *a, **k: object())
    monkeypatch.setattr(cli, "WhisperTranscriber", lambda *a, **k: object())


def _install_loop(monkeypatch, body):
    def loop(deps, session, gemini, recorder, transcriber):
        body(session)
    monkeypatch.setattr(cli, "_conversation_loop", loop)


def _one_turn(session):
    session.add_turn("こんにちは", "こんにちは！", [])


def test_unexpected_exception_still_writes_the_session(
        stub_startup, monkeypatch, tmp_path):
    # A dropped connection or a PortAudio failure used to escape main() with
    # the save sitting after the try block -- every turn of the session lost.
    def body(session):
        _one_turn(session)
        raise RuntimeError("la conexión se cortó")

    _install_loop(monkeypatch, body)
    code = cli.main(["--mode", "partner", "--sessions-dir", str(tmp_path)])

    assert code == 1
    assert len(list(tmp_path.glob("*.md"))) == 1
    assert len(list(tmp_path.glob("*.json"))) == 1


def test_unexpected_exception_tells_the_learner_the_session_was_saved(
        stub_startup, monkeypatch, tmp_path, capsys):
    def body(session):
        _one_turn(session)
        raise RuntimeError("boom")

    _install_loop(monkeypatch, body)
    cli.main(["--mode", "partner", "--sessions-dir", str(tmp_path)])

    err = capsys.readouterr().err
    assert "guardada" in err
    assert "boom" in err


def test_quitting_normally_saves_and_exits_zero(
        stub_startup, monkeypatch, tmp_path):
    _install_loop(monkeypatch, _one_turn)
    code = cli.main(["--mode", "partner", "--sessions-dir", str(tmp_path)])
    assert code == 0
    assert len(list(tmp_path.glob("*.md"))) == 1


def test_ctrl_c_saves_and_exits_zero(stub_startup, monkeypatch, tmp_path):
    def body(session):
        _one_turn(session)
        raise KeyboardInterrupt

    _install_loop(monkeypatch, body)
    code = cli.main(["--mode", "partner", "--sessions-dir", str(tmp_path)])
    assert code == 0
    assert len(list(tmp_path.glob("*.md"))) == 1


def test_fatal_preflight_stops_before_the_loop(monkeypatch, tmp_path):
    monkeypatch.setattr(cli, "VoicevoxClient", lambda *a, **k: FakeVoicevox())
    monkeypatch.setattr(cli, "GeminiClient", lambda *a, **k: FakeGemini())
    monkeypatch.setattr(cli, "run_preflight", lambda *a, **k: [
        CheckResult(name="gemini_key", ok=False, message="falta la clave",
                    fatal=True),
    ])

    def explode(*a, **k):
        raise AssertionError("the loop must not start after a fatal check")

    monkeypatch.setattr(cli, "_conversation_loop", explode)
    assert cli.main(["--mode", "partner", "--sessions-dir", str(tmp_path)]) == 1


def _session(tmp_path, mode="professor"):
    cfg = parse_args(["--mode", mode, "--sessions-dir", str(tmp_path)],
                     env={"GEMINI_API_KEY": "k"})
    return Session(cfg), cfg


def test_finish_session_writes_nothing_for_an_empty_session(tmp_path):
    session, cfg = _session(tmp_path)
    cli.finish_session(session, cfg)
    assert list(tmp_path.iterdir()) == []


def test_finish_session_prints_the_recurring_error_patterns(tmp_path, capsys):
    session, cfg = _session(tmp_path)
    for said in ("公園に行きます", "友達に会いました"):
        session.add_turn(said, "はい", [Correction(
            "grammar", said, said.replace("に", "へ"),
            "Fijate en la partícula.", 5, None, "partícula に")])
    cli.finish_session(session, cfg)
    out = capsys.readouterr().out
    assert "Errores que repetiste" in out
    assert "partícula に — 2 veces" in out


def test_finish_session_survives_an_unwritable_sessions_dir(
        tmp_path, capsys, monkeypatch):
    # The save failing must not mask the error that brought us here.
    session, cfg = _session(tmp_path)
    session.add_turn("a", "b", [])
    monkeypatch.setattr(cli, "save_session",
                        lambda *a, **k: (_ for _ in ()).throw(OSError("disco lleno")))
    cli.finish_session(session, cfg)
    assert "disco lleno" in capsys.readouterr().err
