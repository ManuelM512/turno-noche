import pytest
from jvoice.models import ReferenceProsody
from jvoice.speech.voicevox import VoicevoxClient


class FakeResponse:
    def __init__(self, json_data=None, content=b"", status=200):
        self._json = json_data
        self.content = content
        self.status_code = status

    def json(self):
        return self._json

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(f"HTTP {self.status_code}")


class FakeSession:
    """Records calls and replays queued responses."""

    def __init__(self, responses):
        self.responses = list(responses)
        self.calls = []

    def post(self, url, **kwargs):
        self.calls.append(("POST", url, kwargs))
        return self.responses.pop(0)

    def get(self, url, **kwargs):
        self.calls.append(("GET", url, kwargs))
        return self.responses.pop(0)


QUERY_JSON = {
    "accent_phrases": [
        {
            "moras": [
                {"text": "コ", "consonant": "k", "vowel": "o"},
                {"text": "レ", "consonant": "r", "vowel": "e"},
            ],
            "accent": 1,
        },
        {
            "moras": [
                {"text": "、", "consonant": None, "vowel": "pau"},
                {"text": "ハ", "consonant": "h", "vowel": "a"},
            ],
            "accent": 1,
        },
    ],
    "speedScale": 1.0,
}


def test_prosody_parses_accent_phrases():
    session = FakeSession([FakeResponse(json_data=QUERY_JSON)])
    client = VoicevoxClient("http://x:50021", speaker_id=3, session=session)
    prosody = client.prosody("これは")
    assert isinstance(prosody, ReferenceProsody)
    assert len(prosody.phrases) == 2
    assert prosody.phrases[0].accent == 1


def test_prosody_drops_punctuation_moras():
    # AivisSpeech emits punctuation as a mora with vowel "pau"; leaving it in
    # would offset every downstream mora index by the comma count.
    session = FakeSession([FakeResponse(json_data=QUERY_JSON)])
    client = VoicevoxClient("http://x:50021", speaker_id=3, session=session)
    prosody = client.prosody("これは")
    assert prosody.kana == "コレハ"
    assert all(m.vowel != "pau" for p in prosody.phrases for m in p.moras)


def test_synthesize_posts_query_and_returns_wav_bytes():
    session = FakeSession([
        FakeResponse(json_data=QUERY_JSON),
        FakeResponse(content=b"RIFF....WAVE"),
    ])
    client = VoicevoxClient("http://x:50021", speaker_id=3, session=session)
    wav = client.synthesize("これは")
    assert wav == b"RIFF....WAVE"
    assert session.calls[0][1].endswith("/audio_query")
    assert session.calls[1][1].endswith("/synthesis")
    assert session.calls[1][2]["params"]["speaker"] == 3
    # /synthesis must receive the query /audio_query returned. Without this the
    # test passes on json={}, which the engine rejects - or worse, synthesizes
    # with default prosody, losing every accent the query carried.
    assert session.calls[1][2]["json"] == QUERY_JSON


def test_prosody_drops_a_phrase_whose_moras_are_all_punctuation():
    # AivisSpeech emits a bare 「、」 as its own accent phrase. Keeping it as an
    # empty phrase would misalign phrase indices against the learner's audio.
    query = {"accent_phrases": [
        {"moras": [{"text": "、", "consonant": None, "vowel": "pau"}],
         "accent": 0},
        {"moras": [{"text": "ハ", "consonant": "h", "vowel": "a"}], "accent": 1},
    ]}
    session = FakeSession([FakeResponse(json_data=query)])
    client = VoicevoxClient("http://x:50021", speaker_id=3, session=session)
    prosody = client.prosody("、は")
    assert len(prosody.phrases) == 1
    assert prosody.kana == "ハ"


def test_is_available_false_when_engine_unreachable():
    class DeadSession:
        def get(self, url, **kwargs):
            raise OSError("connection refused")

    client = VoicevoxClient("http://x:50021", speaker_id=3, session=DeadSession())
    assert client.is_available() is False


def test_is_available_true_when_version_endpoint_responds():
    session = FakeSession([FakeResponse(json_data="0.24.1")])
    client = VoicevoxClient("http://x:50021", speaker_id=3, session=session)
    assert client.is_available() is True
