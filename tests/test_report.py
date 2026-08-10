import json
from datetime import datetime
from jvoice.models import Correction, SessionLog, Turn
from jvoice.coach.report import (
    _kind_label,
    recurring_errors,
    render_report,
    save_session,
)


def _c(kind="grammar", corrected="行きました", severity=5, original="行きます"):
    return Correction(kind, original, corrected,
                      "Fijate que hablabas del pasado.", severity)


def _log(turns):
    return SessionLog(mode="professor", model="gemini-3.6-flash",
                      started_at=datetime(2026, 8, 9, 19, 30), turns=turns)


def test_recurring_errors_counts_repeated_corrected_forms():
    log = _log([
        Turn("a", "x", [_c(corrected="に")]),
        Turn("b", "y", [_c(corrected="に")]),
        Turn("c", "z", [_c(corrected="を")]),
    ])
    assert recurring_errors(log)[0] == ("に", 2)


def test_recurring_errors_excludes_single_occurrences():
    log = _log([Turn("a", "x", [_c(corrected="を")])])
    assert recurring_errors(log) == []


def test_report_leads_with_recurring_errors():
    log = _log([
        Turn("a", "x", [_c(corrected="に")]),
        Turn("b", "y", [_c(corrected="に")]),
    ])
    report = render_report(log)
    assert report.index("Errores que repetiste") < report.index("Todas las correcciones")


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
