import threading
import time

import pytest

from jvoice.cli import Deps, TurnResult, opening_turn, run_turn, submit_turn
from jvoice.brain.gemini import RateLimited
from jvoice.config import parse_args
from jvoice.models import Correction
from jvoice.session import Session
from jvoice.brain.reply import ReplyGenerator
from tests.fakes import FakeGemini, FakeVoicevox


class RecordingAnalyst:
    """Records its calls and returns a fixed correction list."""

    def __init__(self, corrections=None):
        self.corrections = list(corrections or [])
        self.calls = []

    def analyze(self, learner_text, history_text):
        self.calls.append((learner_text, history_text))
        return list(self.corrections)


class FailingAnalyst:
    def analyze(self, *a, **k):
        raise RuntimeError("analyst exploded")


def _deps(mode="partner", gemini=None, voicevox=None, analyst=None):
    # The reply generator gets its own fake: analyst and reply run on separate
    # threads, and a shared response queue would be popped non-deterministically.
    cfg = parse_args(["--mode", mode], env={"GEMINI_API_KEY": "k"})
    return Deps(
        config=cfg,
        reply_generator=ReplyGenerator(gemini or FakeGemini(["はい、そうですね。"])),
        analyst=analyst,
        voicevox=voicevox or FakeVoicevox(),
    )


def test_partner_mode_produces_a_reply_and_no_corrections():
    deps = _deps()
    session = Session(deps.config)
    result = run_turn(deps, session, "昨日映画を見に行きます")
    assert result.display_text == "はい、そうですね。"
    assert result.corrections == []


def test_partner_mode_never_calls_the_analyst():
    analyst = RecordingAnalyst()
    deps = _deps(mode="partner", analyst=analyst)
    run_turn(deps, Session(deps.config), "こんにちは")
    assert analyst.calls == []


def test_professor_mode_calls_the_analyst_with_the_learner_text():
    analyst = RecordingAnalyst()
    deps = _deps(mode="professor", analyst=analyst)
    run_turn(deps, Session(deps.config), "こんにちは")
    assert analyst.calls[0][0] == "こんにちは"


def test_a_failing_analyst_does_not_break_the_conversation():
    # The reply matters more than the correction; analysis failure degrades.
    deps = _deps(mode="professor", analyst=FailingAnalyst())
    result = run_turn(deps, Session(deps.config), "こんにちは")
    assert result.display_text == "はい、そうですね。"
    assert result.corrections == []


def test_turn_is_appended_to_the_session_log():
    deps = _deps()
    session = Session(deps.config)
    run_turn(deps, session, "こんにちは")
    assert len(session.log.turns) == 1
    assert session.log.turns[0].learner_text == "こんにちは"


def test_reply_is_spoken_without_reading_annotations():
    voicevox = FakeVoicevox()
    deps = _deps(gemini=FakeGemini(["映画（えいが）ですか？"]), voicevox=voicevox)
    run_turn(deps, Session(deps.config), "はい")
    assert voicevox.spoken == ["映画ですか？"]


def test_missing_voicevox_does_not_break_the_turn():
    # The spec requires degrading to text-only, not dying.
    voicevox = FakeVoicevox(available=False)
    deps = _deps(voicevox=voicevox)
    result = run_turn(deps, Session(deps.config), "こんにちは")
    assert result.display_text
    assert voicevox.spoken == []


def test_history_is_included_in_the_second_turn():
    gemini = FakeGemini(["一つ目", "二つ目"])
    deps = _deps(gemini=gemini)
    session = Session(deps.config)
    run_turn(deps, session, "最初")
    run_turn(deps, session, "次")
    assert "最初" in gemini.calls[1]["contents"]


def test_a_missing_voicevox_is_announced_once_not_every_turn(capsys):
    # A tutor that goes mute with no explanation reads as a broken tool; a
    # warning on every turn is just noise.
    deps = _deps(gemini=FakeGemini(["一つ目", "二つ目", "三つ目"]),
                 voicevox=FakeVoicevox(available=False))
    session = Session(deps.config)
    for text in ("一", "二", "三"):
        run_turn(deps, session, text)
    assert capsys.readouterr().err.count("motor de voz") == 1


def test_an_empty_reply_is_explained_instead_of_crashing(capsys):
    # response.text is None when Gemini filters or truncates a candidate.
    deps = _deps(gemini=FakeGemini([""]))
    session = Session(deps.config)
    result = run_turn(deps, session, "こんにちは")
    assert result.display_text == ""
    assert "no devolvió nada" in capsys.readouterr().out
    # The learner's turn still reaches the record, and the blank tutor line
    # does not pollute the next prompt.
    assert session.log.turns[0].learner_text == "こんにちは"
    assert "先生:" not in session.transcript_for_prompt()


def test_an_empty_reply_is_not_spoken():
    voicevox = FakeVoicevox()
    deps = _deps(gemini=FakeGemini([""]), voicevox=voicevox)
    run_turn(deps, Session(deps.config), "こんにちは")
    assert voicevox.spoken == []


def _correction(severity, recast="行きましたね"):
    return Correction("grammar", "行きます", "行きました",
                      "Fijate que era pasado.", severity, recast=recast,
                      pattern="pasado de verbo")


def test_correction_at_threshold_is_spoken_inline():
    analyst = RecordingAnalyst([_correction(8)])
    deps = _deps(mode="professor", analyst=analyst)
    result = run_turn(deps, Session(deps.config), "行きます")
    assert result.spoken_recasts == ["行きましたね"]
    assert result.display_text.startswith("行きましたね")


def test_correction_below_threshold_is_not_spoken():
    analyst = RecordingAnalyst([_correction(7)])
    deps = _deps(mode="professor", analyst=analyst)
    result = run_turn(deps, Session(deps.config), "行きます")
    assert result.spoken_recasts == []
    assert result.display_text == "はい、そうですね。"
    # It still reaches the report.
    assert len(result.corrections) == 1


def test_correction_without_a_recast_is_never_spoken():
    analyst = RecordingAnalyst([_correction(10, recast=None)])
    deps = _deps(mode="professor", analyst=analyst)
    result = run_turn(deps, Session(deps.config), "行きます")
    assert result.spoken_recasts == []


def test_custom_threshold_is_honoured():
    # NOTE: RecordingAnalyst fabricates a severity-6 correction that already
    # carries a recast. The real analyst only emits one above the threshold it
    # was prompted with -- and that prompt used to hardcode 8, so with
    # --recast-threshold 5 it returned null and nothing was ever spoken. This
    # fake papered over exactly that gap: the filter below was honouring a
    # threshold the analyst never heard about. See
    # test_analyst.py::test_recast_rule_carries_the_configured_threshold.
    cfg = parse_args(["--mode", "professor", "--recast-threshold", "5"],
                     env={"GEMINI_API_KEY": "k"})
    deps = Deps(config=cfg,
                reply_generator=ReplyGenerator(FakeGemini(["はい。"])),
                analyst=RecordingAnalyst([_correction(6)]),
                voicevox=FakeVoicevox())
    result = run_turn(deps, Session(cfg), "行きます")
    assert result.spoken_recasts == ["行きましたね"]


def test_the_recast_is_not_stored_as_what_the_teacher_said():
    # The recast belongs to this turn only. Stored in tutor_text it leaked into
    # the conversation history and into the report's "lo que dijo el profesor".
    deps = _deps(mode="professor", analyst=RecordingAnalyst([_correction(9)]))
    session = Session(deps.config)
    run_turn(deps, session, "行きます")
    assert session.log.turns[0].tutor_text == "はい、そうですね。"
    assert "行きましたね" not in session.transcript_for_prompt()


# --- rate limiting -------------------------------------------------------

class RateLimitedReply:
    def reply(self, history_text, learner_text):
        raise RateLimited("Gemini sigue limitando las peticiones.")


def test_a_rate_limited_turn_keeps_the_learner_text_for_a_resend(capsys):
    # The spec's failure table: "The learner's turn is preserved." Composing
    # an N4 sentence is the expensive part; re-recording it is the punishment.
    deps = _deps()
    deps.reply_generator = RateLimitedReply()
    result, pending = submit_turn(deps, Session(deps.config), "昨日映画を見ました")
    assert result is None
    assert pending == "昨日映画を見ました"
    assert "[E]" in capsys.readouterr().out


def test_a_successful_turn_leaves_nothing_pending():
    deps = _deps()
    result, pending = submit_turn(deps, Session(deps.config), "こんにちは")
    assert result is not None
    assert pending == ""


def test_a_fast_reply_failure_is_not_delayed_by_the_analyst():
    # The reply is what matters. Waiting on the analyst's full rate-limit
    # backoff (~14 s) before surfacing an instant reply failure is dead time.
    release = threading.Event()

    class SlowAnalyst:
        def analyze(self, *a, **k):
            release.wait(10)
            return []

    class InstantFailure:
        def reply(self, *a, **k):
            raise RuntimeError("se cayó la conexión")

    deps = _deps(mode="professor", analyst=SlowAnalyst())
    deps.reply_generator = InstantFailure()

    started = time.monotonic()
    with pytest.raises(RuntimeError):
        run_turn(deps, Session(deps.config), "行きます")
    elapsed = time.monotonic() - started
    release.set()
    assert elapsed < 2.0


# --- the tutor's opening turn -------------------------------------------

def test_the_tutor_opens_the_session():
    # Without this the session started in silence and the learner had to
    # invent the first sentence, despite the prompt telling the model to open.
    voicevox = FakeVoicevox()
    deps = _deps(gemini=FakeGemini(["こんにちは。今日は何をしましたか？"]),
                 voicevox=voicevox)
    session = Session(deps.config)
    result = opening_turn(deps, session)
    assert result.display_text == "こんにちは。今日は何をしましたか？"
    assert voicevox.spoken == ["こんにちは。今日は何をしましたか？"]


def test_the_opening_enters_the_conversation_history():
    deps = _deps(gemini=FakeGemini(["こんにちは。", "そうですか。"]))
    session = Session(deps.config)
    opening_turn(deps, session)
    run_turn(deps, session, "はい")
    assert session.log.turns[0].tutor_text == "こんにちは。"
    assert "先生: こんにちは。" in session.transcript_for_prompt()
    # No learner line is invented for a turn the learner did not take.
    assert "学習者: \n" not in session.transcript_for_prompt()


def test_the_opening_uses_the_topic_when_one_was_given():
    cfg = parse_args(["--mode", "partner", "--topic", "旅行"],
                     env={"GEMINI_API_KEY": "k"})
    gemini = FakeGemini(["旅行は好きですか？"])
    deps = Deps(config=cfg,
                reply_generator=ReplyGenerator(gemini, cfg.level, cfg.topic),
                voicevox=FakeVoicevox())
    opening_turn(deps, Session(cfg))
    assert "旅行" in gemini.calls[0]["contents"]


def test_a_failed_opening_does_not_prevent_the_session_starting(capsys):
    class FailingOpening:
        def opening(self):
            raise RuntimeError("sin red")

    deps = _deps()
    deps.reply_generator = FailingOpening()
    session = Session(deps.config)
    result = opening_turn(deps, session)
    assert result.display_text == ""
    assert session.log.turns == []
    assert "Arrancá vos" in capsys.readouterr().err
