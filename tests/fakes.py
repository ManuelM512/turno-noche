"""Test doubles. The whole suite must pass with no network and no engine."""


class FakeGemini:
    """Stands in for GeminiClient. Replays queued responses in order."""

    def __init__(self, responses=None):
        self.responses = list(responses or [])
        self.calls = []

    def queue(self, response):
        self.responses.append(response)
        return self

    def generate(self, system, contents, schema=None):
        self.calls.append({"system": system, "contents": contents, "schema": schema})
        if not self.responses:
            raise AssertionError("FakeGemini ran out of queued responses")
        return self.responses.pop(0)


class FakeVoicevox:
    """Stands in for VoicevoxClient."""

    def __init__(self, available=True):
        self.available = available
        self.spoken = []

    def is_available(self):
        return self.available

    def synthesize(self, text):
        self.spoken.append(text)
        return b"RIFF-fake-wav"
