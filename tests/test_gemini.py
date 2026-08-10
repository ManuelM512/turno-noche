import pytest
from jvoice.brain.gemini import GeminiClient, RateLimited


class StructuredException(Exception):
    """Test exception with structured code and status attributes."""
    def __init__(self, code=None, status=None, message="test error"):
        self.code = code
        self.status = status
        super().__init__(message)


class FakeModels:
    def __init__(self, behaviours):
        self.behaviours = list(behaviours)
        self.calls = []

    def generate_content(self, **kwargs):
        self.calls.append(kwargs)
        b = self.behaviours.pop(0)
        if isinstance(b, Exception):
            raise b
        return type("R", (), {"text": b})()


class FakeClient:
    def __init__(self, behaviours):
        self.models = FakeModels(behaviours)


def test_generate_returns_text():
    client = GeminiClient("k", "m", client=FakeClient(["そうですね"]))
    assert client.generate("sys", "hola") == "そうですね"


def test_generate_returns_empty_string_when_the_sdk_yields_no_text():
    # google-genai sets response.text to None when a candidate is filtered
    # (SAFETY/RECITATION) or truncated with no parts. generate() is annotated
    # -> str, and callers do raw.strip() -- returning None crashed the turn.
    client = GeminiClient("k", "m", client=FakeClient([None]))
    assert client.generate("sys", "hola") == ""


def test_system_instruction_is_passed_through():
    fake = FakeClient(["ok"])
    GeminiClient("k", "m", client=fake).generate("SYSTEM", "user text")
    cfg = fake.models.calls[0]["config"]
    assert cfg.system_instruction == "SYSTEM"


def test_retries_on_rate_limit_then_succeeds():
    slept = []
    fake = FakeClient([RuntimeError("429 RESOURCE_EXHAUSTED"), "ok"])
    client = GeminiClient("k", "m", client=fake, sleep=slept.append)
    assert client.generate("s", "c") == "ok"
    assert len(slept) == 1


def test_backoff_grows_between_attempts():
    slept = []
    fake = FakeClient([
        RuntimeError("429 quota"), RuntimeError("429 quota"), "ok",
    ])
    client = GeminiClient("k", "m", client=fake, sleep=slept.append)
    client.generate("s", "c")
    assert slept[1] > slept[0]


def test_raises_rate_limited_after_exhausting_retries():
    fake = FakeClient([RuntimeError("429 quota")] * 5)
    client = GeminiClient("k", "m", client=fake, sleep=lambda s: None, max_retries=3)
    with pytest.raises(RateLimited):
        client.generate("s", "c")


def test_non_rate_limit_errors_are_not_retried():
    fake = FakeClient([ValueError("bad request"), "never reached"])
    client = GeminiClient("k", "m", client=fake, sleep=lambda s: None)
    with pytest.raises(ValueError):
        client.generate("s", "c")


def test_schema_requests_json_mime_type():
    fake = FakeClient(['{"a": 1}'])
    schema = {"type": "object"}
    GeminiClient("k", "m", client=fake).generate("s", "c", schema=schema)
    cfg = fake.models.calls[0]["config"]
    assert cfg.response_mime_type == "application/json"
    assert cfg.response_schema == schema


def test_structured_code_429_is_rate_limit():
    """An exception with code=429 attribute is detected as rate limit."""
    slept = []
    exc_with_code = StructuredException(code=429, message="plain text with no 429 substring")
    fake = FakeClient([exc_with_code, "ok"])
    client = GeminiClient("k", "m", client=fake, sleep=slept.append)
    assert client.generate("s", "c") == "ok"
    assert len(slept) == 1


def test_structured_status_resource_exhausted_is_rate_limit():
    """An exception with status=RESOURCE_EXHAUSTED attribute is detected."""
    slept = []
    exc_with_status = StructuredException(status="RESOURCE_EXHAUSTED", message="some other message")
    fake = FakeClient([exc_with_status, "ok"])
    client = GeminiClient("k", "m", client=fake, sleep=slept.append)
    assert client.generate("s", "c") == "ok"
    assert len(slept) == 1


def test_non_rate_limit_code_with_429_in_string_is_not_retried():
    """Regression test: code=400 whose string contains '429' must NOT be retried."""
    slept = []
    # Simulate an APIError with code=400 but message body containing "429"
    exc_400_with_429_in_message = StructuredException(
        code=400,
        message='400 Bad Request. {"error": {"code": 429, "message": "something"}}'
    )
    fake = FakeClient([exc_400_with_429_in_message, "never reached"])
    client = GeminiClient("k", "m", client=fake, sleep=slept.append)
    with pytest.raises(StructuredException):
        client.generate("s", "c")
    # Verify sleep was never called — the error propagated immediately
    assert len(slept) == 0


def test_plain_runtime_error_with_429_still_detected_via_fallback():
    """Plain RuntimeError without structured attributes is detected by substring."""
    slept = []
    fake = FakeClient([RuntimeError("429 quota"), "ok"])
    client = GeminiClient("k", "m", client=fake, sleep=slept.append)
    assert client.generate("s", "c") == "ok"
    assert len(slept) == 1
