from jvoice.config import parse_args
from jvoice.preflight import run_preflight
from tests.fakes import FakeVoicevox


class FakeGeminiModels:
    def __init__(self, models):
        self._models = models

    def list_models(self):
        return self._models


class FakeGeminiRaises:
    def list_models(self):
        raise RuntimeError("API unavailable")


def _cfg(**kw):
    argv = ["--mode", "partner"]
    for k, v in kw.items():
        argv += [f"--{k.replace('_', '-')}", str(v)]
    return parse_args(argv, env={"GEMINI_API_KEY": "k"})


def _results(cfg, voicevox, gemini, devices=("0: Mic",), devices_fn=None,
             whisper_cached=True):
    return {
        r.name: r
        for r in run_preflight(cfg, voicevox, gemini,
                               devices_fn or (lambda: list(devices)),
                               lambda name: whisper_cached)
    }


def test_all_checks_pass_in_the_happy_path():
    r = _results(_cfg(), FakeVoicevox(), FakeGeminiModels(["gemini-3.6-flash"]))
    assert all(c.ok for c in r.values())


def test_voicevox_down_is_reported_but_not_fatal():
    # The spec requires degrading to text-only rather than refusing to start.
    r = _results(_cfg(), FakeVoicevox(available=False),
                 FakeGeminiModels(["gemini-3.6-flash"]))
    assert r["voicevox"].ok is False
    assert r["voicevox"].fatal is False


def test_missing_api_key_is_fatal():
    cfg = parse_args(["--mode", "partner"], env={})
    r = _results(cfg, FakeVoicevox(), FakeGeminiModels(["gemini-3.6-flash"]))
    assert r["gemini_key"].ok is False
    assert r["gemini_key"].fatal is True


def test_no_input_device_is_fatal():
    r = _results(_cfg(), FakeVoicevox(), FakeGeminiModels(["gemini-3.6-flash"]),
                 devices=())
    assert r["microphone"].ok is False
    assert r["microphone"].fatal is True


def test_unknown_model_is_fatal_and_lists_alternatives():
    # Model ids change; the configured default must be verified, not trusted.
    r = _results(_cfg(model="gemini-does-not-exist"),
                 FakeVoicevox(), FakeGeminiModels(["gemini-3.6-flash"]))
    assert r["model"].ok is False
    assert r["model"].fatal is True
    assert "gemini-3.6-flash" in r["model"].message


def test_model_check_skipped_without_api_key():
    cfg = parse_args(["--mode", "partner"], env={})
    r = _results(cfg, FakeVoicevox(), FakeGeminiModels([]))
    assert "model" not in r


def test_cached_whisper_model_passes():
    r = _results(_cfg(), FakeVoicevox(), FakeGeminiModels(["gemini-3.6-flash"]),
                 whisper_cached=True)
    assert r["whisper"].ok is True


def test_uncached_whisper_model_warns_about_the_wait_without_blocking_startup():
    # Whisper loads lazily, so an uncached model turns the learner's first
    # turn into a silent multi-minute download after an all-green preflight.
    r = _results(_cfg(), FakeVoicevox(), FakeGeminiModels(["gemini-3.6-flash"]),
                 whisper_cached=False)
    assert r["whisper"].ok is False
    assert r["whisper"].fatal is False
    message = r["whisper"].message.lower()
    assert "minutos" in message and "descarga" in message


def test_whisper_check_never_triggers_a_download():
    # The detector is called with the model name and nothing else; preflight
    # must not instantiate WhisperModel to find out.
    seen = []
    run_preflight(_cfg(whisper_model="medium"), FakeVoicevox(),
                  FakeGeminiModels(["gemini-3.6-flash"]),
                  lambda: ["0: Mic"], lambda name: seen.append(name) or True)
    assert seen == ["medium"]


def test_device_enumeration_failure_is_a_fatal_check_not_a_traceback():
    # PortAudio raises over RDP and where no audio service is running. A
    # traceback out of preflight is the exact failure preflight exists to stop.
    def boom():
        raise OSError("PortAudio no arrancó")

    r = _results(_cfg(), FakeVoicevox(), FakeGeminiModels(["gemini-3.6-flash"]),
                 devices_fn=boom)
    assert r["microphone"].ok is False
    assert r["microphone"].fatal is True
    assert "PortAudio no arrancó" in r["microphone"].message


def test_whisper_detector_failure_is_reported_but_not_fatal():
    def boom(name):
        raise OSError("cache ilegible")

    r = {r.name: r for r in run_preflight(
        _cfg(), FakeVoicevox(), FakeGeminiModels(["gemini-3.6-flash"]),
        lambda: ["0: Mic"], boom)}
    assert r["whisper"].ok is False
    assert r["whisper"].fatal is False
    assert "cache ilegible" in r["whisper"].message


def test_model_check_handles_exception_from_list_models():
    # list_models() raising is a hard failure - the model list cannot be verified.
    r = _results(_cfg(), FakeVoicevox(), FakeGeminiRaises())
    assert r["model"].ok is False
    assert r["model"].fatal is True
    # Error message must indicate the underlying problem.
    assert "API unavailable" in r["model"].message
