import json
from datetime import datetime
from jvoice.models import Correction, SessionLog, Turn
from jvoice.coach.report import (
    _kind_label,
    recurring_errors,
    render_report,
    save_session,
)


def _c(kind="grammar", corrected="行きました", severity=5, original="行きます",
       pattern="pasado de verbo"):
    return Correction(kind, original, corrected,
                      "Fijate que hablabas del pasado.", severity,
                      pattern=pattern)


def _log(turns):
    return SessionLog(mode="professor", model="gemini-3.6-flash",
                      started_at=datetime(2026, 8, 9, 19, 30), turns=turns)


def test_recurring_errors_groups_by_pattern_not_by_corrected_text():
    # The whole point of the section: in real analyst output `corrected` is the
    # fixed phrase, so four に errors are four different strings and grouping
    # on them reported nothing at all.
    log = _log([
        Turn("a", "x", [_c(corrected="公園に行きます", pattern="partícula に")]),
        Turn("b", "y", [_c(corrected="駅に着きました", pattern="partícula に")]),
        Turn("c", "z", [_c(corrected="友達に会いました", pattern="partícula に")]),
        Turn("d", "w", [_c(corrected="パンを食べます", pattern="partícula を")]),
    ])
    assert recurring_errors(log)[0] == ("partícula に", 3)


def test_recurring_errors_excludes_single_occurrences():
    log = _log([Turn("a", "x", [_c(corrected="を", pattern="partícula を")])])
    assert recurring_errors(log) == []


def test_recurring_errors_ignores_corrections_without_a_pattern():
    # An unlabelled correction says nothing about what recurs; lumping them
    # together under "" would invent a pattern that does not exist.
    log = _log([
        Turn("a", "x", [_c(corrected="に", pattern="")]),
        Turn("b", "y", [_c(corrected="を", pattern="")]),
        Turn("c", "z", [_c(corrected="へ", pattern="")]),
    ])
    assert recurring_errors(log) == []


def test_report_leads_with_recurring_errors():
    log = _log([
        Turn("a", "x", [_c(corrected="公園に行きます", pattern="partícula に")]),
        Turn("b", "y", [_c(corrected="駅に着きました", pattern="partícula に")]),
    ])
    report = render_report(log)
    assert report.index("Errores que repetiste") < report.index("Todas las correcciones")
    assert "partícula に" in report


def test_report_orders_corrections_by_descending_severity():
    log = _log([Turn("a", "x", [_c(corrected="低", severity=2),
                                _c(corrected="高", severity=9)])])
    report = render_report(log)
    assert report.index("高") < report.index("低")


def test_report_includes_turn_count_and_mode():
    log = _log([Turn("a", "x", []), Turn("b", "y", [])])
    report = render_report(log)
    assert "**professor**" in report
    assert "Turnos: **2**" in report


def test_partner_session_report_says_no_corrections_were_made():
    log = SessionLog(mode="partner", model="m", turns=[Turn("a", "x", [])])
    assert "sin correcciones" in render_report(log).lower()


def test_report_shows_spanish_label_for_correction_kind_not_the_raw_english():
    log = _log([Turn("a", "x", [_c(kind="grammar")])])
    report = render_report(log)
    assert "gramática" in report
    assert "grammar" not in report


def test_kind_label_falls_back_to_raw_value_for_unrecognised_kind():
    assert _kind_label("mystery") == "mystery"


def test_save_session_writes_both_json_and_markdown(tmp_path):
    log = _log([Turn("こんにちは", "こんにちは！", [_c()])])
    json_path, md_path = save_session(log, tmp_path)
    assert json_path.exists() and md_path.exists()
    data = json.loads(json_path.read_text(encoding="utf-8"))
    assert data["turns"][0]["learner_text"] == "こんにちは"
    assert data["turns"][0]["corrections"][0]["severity"] == 5


def test_saved_files_share_a_timestamped_stem(tmp_path):
    json_path, md_path = save_session(_log([]), tmp_path)
    assert json_path.stem == md_path.stem
    assert json_path.stem.startswith("2026-08-09")
