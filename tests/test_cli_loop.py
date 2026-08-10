from jvoice.cli import Deps, TurnResult, run_turn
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


def _correction(severity, recast="行きましたね"):
    return Correction("grammar", "行きます", "行きました",
                      "Fijate que era pasado.", severity, recast=recast)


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
