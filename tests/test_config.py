import pytest
from jvoice.config import Config, parse_args


def test_defaults_are_applied():
    cfg = parse_args(["--mode", "partner"], env={"GEMINI_API_KEY": "k"})
    assert cfg.mode == "partner"
    assert cfg.model == "gemini-3.6-flash"
    assert cfg.recast_threshold == 8
    assert cfg.voicevox_url == "http://127.0.0.1:50021"
    assert cfg.level == "N4"
    assert cfg.topic is None


def test_mode_is_required():
    # Mode is fixed at session start, so it must be chosen explicitly.
    with pytest.raises(SystemExit):
        parse_args([], env={"GEMINI_API_KEY": "k"})


def test_recast_threshold_must_be_in_severity_range():
    with pytest.raises(SystemExit):
        parse_args(["--mode", "professor", "--recast-threshold", "11"],
                   env={"GEMINI_API_KEY": "k"})


def test_api_key_read_from_environment():
    cfg = parse_args(["--mode", "partner"], env={"GEMINI_API_KEY": "secret"})
    assert cfg.api_key == "secret"


def test_missing_api_key_is_none_not_an_error():
    # Preflight reports this with a helpful message; parsing should not crash.
    cfg = parse_args(["--mode", "partner"], env={})
    assert cfg.api_key is None


def test_topic_and_overrides_are_honoured():
    cfg = parse_args(
        ["--mode", "professor", "--topic", "旅行", "--model", "gemini-3.5-flash",
         "--recast-threshold", "5"],
        env={"GEMINI_API_KEY": "k"},
    )
    assert cfg.topic == "旅行"
    assert cfg.model == "gemini-3.5-flash"
    assert cfg.recast_threshold == 5
