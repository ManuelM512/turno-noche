# Japanese Voice Tutor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A terminal tool for spoken Japanese practice with two modes — a conversation partner that never corrects, and a professor that corrects grammar, naturalness, and (later) pronunciation.

**Architecture:** Cascaded pipeline. Push-to-talk audio is transcribed locally by faster-whisper, sent as text to Gemini for a reply, and spoken by a local VOICEVOX/AivisSpeech engine. In professor mode a second, concurrent Gemini call analyses the learner's turn and returns structured corrections. Corrections above a severity threshold are spoken inline; the rest land in an end-of-session Markdown report.

**Tech Stack:** Python 3.13, `sounddevice`, `faster-whisper`, `requests`, `google-genai`, `pytest`. VOICEVOX or AivisSpeech runs as a separate local HTTP service.

**Source spec:** `docs/superpowers/specs/2026-08-09-japanese-voice-tutor-design.md`

**Scope of this plan:** Phases 1–5 of the spec's build order — a fully working two-mode tutor with grammar and naturalness correction. The pronunciation analyser (phase 2 of the spec) gets its own plan once this tool is in real use; Task 9 creates its interface stub so nothing needs restructuring later.

## Global Constraints

- **Python 3.13.** The existing `japan-competitive/` code targets it.
- **Windows is the primary platform.** No dependency may require a C compiler. This is why `pyopenjtalk` is excluded and VOICEVOX's HTTP API is used for prosody instead.
- **Learner L1 is Rioplatense Spanish (Uruguayan).** All learner-facing explanatory copy uses voseo. Never neutral or peninsular Spanish.
- **Severity scale is 1–10.** Recast threshold default 8, configurable via `--recast-threshold`.
- **Mode is fixed at session start.** No mid-session switching.
- **Tutor replies are capped at 2–3 sentences** and always end by handing the turn back.
- **Default Gemini model: `gemini-3.6-flash`.** Configurable via `--model`; preflight verifies it exists rather than trusting the constant.
- **No network or hardware in tests.** Every external dependency has a fake. `pytest` must pass with VOICEVOX stopped and no API key set.
- **Commit after every task.**

---

## File Structure

```
jvoice/
  __init__.py
  models.py          Core data types: AudioTurn, Transcript, Correction, Mora,
                     AccentPhrase, ReferenceProsody, Turn, SessionLog
  config.py          Config dataclass + CLI argument parsing
  text.py            Display/speech text splitting (reading annotations)
  audio/
    __init__.py
    capture.py       Recorder: press-to-start/press-to-stop -> AudioTurn
    playback.py      play_wav(bytes)
  asr/
    __init__.py
    whisper.py       WhisperTranscriber: AudioTurn -> Transcript
  speech/
    __init__.py
    voicevox.py      VoicevoxClient: prosody() + synthesize()
  brain/
    __init__.py
    gemini.py        GeminiClient (retry/backoff) + FakeGemini
    prompts.py       Conversation and analyst prompt text
    reply.py         ReplyGenerator: history -> tutor reply
    analyst.py       Analyst: learner turn -> list[Correction]
  coach/
    __init__.py
    pronunciation.py PronunciationAnalyzer (stub in this plan)
    report.py        SessionLog -> Markdown
  preflight.py       Startup checks for mic, VOICEVOX, Gemini, Whisper
  session.py         Session: conversation state, history trimming
  cli.py             Main loop, key handling, entry point
tests/
  test_models.py  test_config.py  test_text.py  test_voicevox.py
  test_capture.py  test_whisper.py  test_gemini.py  test_reply.py
  test_analyst.py  test_preflight.py  test_session.py  test_report.py
  test_cli_loop.py  fakes.py
```

Files are split by responsibility, not layer. `cli.py` holds only the loop and key handling; anything testable lives elsewhere so the untestable hardware surface stays as small as possible.

---

### Task 1: Project scaffolding and core data types

**Files:**
- Create: `pyproject.toml`, `jvoice/__init__.py`, `jvoice/models.py`, `tests/__init__.py`
- Test: `tests/test_models.py`

**Interfaces:**
- Consumes: nothing
- Produces: `AudioTurn(pcm: bytes, sample_rate: int, path: Path | None)`, `Transcript(text: str, avg_logprob: float, audio: AudioTurn)`, `Correction(kind: str, original: str, corrected: str, explanation: str, severity: int, recast: str | None)`, `Mora(text: str, consonant: str | None, vowel: str)`, `AccentPhrase(moras: tuple[Mora, ...], accent: int)`, `ReferenceProsody(phrases: tuple[AccentPhrase, ...])` with `.kana` property, `Turn(learner_text, tutor_text, corrections, audio_path, timestamp)`, `SessionLog(mode, model, started_at, turns)`

- [ ] **Step 1: Create `pyproject.toml`**

```toml
[project]
name = "jvoice"
version = "0.1.0"
requires-python = ">=3.13"
dependencies = [
    "sounddevice>=0.4.6",
    "numpy>=1.26",
    "faster-whisper>=1.0",
    "requests>=2.31",
    "google-genai>=1.0",
]

[project.optional-dependencies]
dev = ["pytest>=8.0"]

[project.scripts]
jvoice = "jvoice.cli:main"

[tool.pytest.ini_options]
testpaths = ["tests"]
```

- [ ] **Step 2: Write the failing test**

Create `tests/test_models.py`:

```python
import pytest
from jvoice.models import (
    AudioTurn, Transcript, Correction, Mora, AccentPhrase, ReferenceProsody,
)


def test_correction_accepts_valid_severity():
    c = Correction(
        kind="grammar",
        original="映画を見に行きます",
        corrected="映画を見に行きました",
        explanation="Estabas hablando de ayer, asi que va en pasado.",
        severity=6,
    )
    assert c.severity == 6
    assert c.recast is None


def test_correction_rejects_severity_outside_1_to_10():
    with pytest.raises(ValueError):
        Correction("grammar", "a", "b", "c", severity=0)
    with pytest.raises(ValueError):
        Correction("grammar", "a", "b", "c", severity=11)


def test_correction_rejects_unknown_kind():
    with pytest.raises(ValueError):
        Correction("spelling", "a", "b", "c", severity=5)


def test_reference_prosody_kana_joins_moras_across_phrases():
    p = ReferenceProsody(phrases=(
        AccentPhrase(moras=(Mora("こ", "k", "o"), Mora("れ", "r", "e")), accent=1),
        AccentPhrase(moras=(Mora("は", "h", "a"),), accent=1),
    ))
    assert p.kana == "これは"


def test_audio_turn_duration_seconds():
    # 16-bit mono at 16 kHz: 32000 bytes == 1 second
    turn = AudioTurn(pcm=b"\x00" * 32000, sample_rate=16000)
    assert turn.duration_seconds == pytest.approx(1.0)
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `pytest tests/test_models.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'jvoice.models'`

- [ ] **Step 4: Write the implementation**

Create `jvoice/__init__.py` (empty) and `jvoice/models.py`:

```python
"""Core data types shared across the tutor.

Every correction source produces `Correction`, whatever its origin. That
uniformity is what lets the pronunciation analyser land later without the
report or the CLI changing.
"""
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

VALID_KINDS = frozenset({"grammar", "naturalness", "pronunciation"})


@dataclass(frozen=True)
class AudioTurn:
    """One recorded learner utterance: 16-bit mono PCM."""

    pcm: bytes
    sample_rate: int
    path: Path | None = None

    @property
    def duration_seconds(self) -> float:
        return len(self.pcm) / 2 / self.sample_rate


@dataclass(frozen=True)
class Transcript:
    text: str
    avg_logprob: float
    audio: AudioTurn


@dataclass(frozen=True)
class Correction:
    kind: str
    original: str
    corrected: str
    explanation: str
    severity: int
    recast: str | None = None

    def __post_init__(self) -> None:
        if self.kind not in VALID_KINDS:
            raise ValueError(f"unknown correction kind: {self.kind!r}")
        if not 1 <= self.severity <= 10:
            raise ValueError(f"severity must be 1-10, got {self.severity}")


@dataclass(frozen=True)
class Mora:
    text: str
    consonant: str | None
    vowel: str


@dataclass(frozen=True)
class AccentPhrase:
    moras: tuple[Mora, ...]
    accent: int
    """1-based index of the accent nucleus; equals len(moras) or 0 for heiban."""


@dataclass(frozen=True)
class ReferenceProsody:
    phrases: tuple[AccentPhrase, ...]

    @property
    def kana(self) -> str:
        return "".join(m.text for p in self.phrases for m in p.moras)


@dataclass
class Turn:
    learner_text: str
    tutor_text: str
    corrections: list[Correction] = field(default_factory=list)
    audio_path: Path | None = None
    timestamp: datetime = field(default_factory=datetime.now)


@dataclass
class SessionLog:
    mode: str
    model: str
    started_at: datetime = field(default_factory=datetime.now)
    turns: list[Turn] = field(default_factory=list)
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pytest tests/test_models.py -v`
Expected: 5 passed

- [ ] **Step 6: Commit**

```bash
git add pyproject.toml jvoice/ tests/
git commit -m "feat: add core data types for the voice tutor"
```

---

### Task 2: Configuration and CLI arguments

**Files:**
- Create: `jvoice/config.py`
- Test: `tests/test_config.py`

**Interfaces:**
- Consumes: nothing
- Produces: `Config` frozen dataclass with fields `mode, model, recast_threshold, voicevox_url, speaker_id, whisper_model, level, topic, sessions_dir, api_key`; and `parse_args(argv: list[str]) -> Config`

- [ ] **Step 1: Write the failing test**

Create `tests/test_config.py`:

```python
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pytest tests/test_config.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'jvoice.config'`

- [ ] **Step 3: Write the implementation**

Create `jvoice/config.py`:

```python
"""Runtime configuration.

The Gemini model id is a default, not an assumption: model names change, so
preflight verifies the configured one actually exists.
"""
import argparse
import os
from dataclasses import dataclass
from pathlib import Path

DEFAULT_MODEL = "gemini-3.6-flash"
DEFAULT_VOICEVOX_URL = "http://127.0.0.1:50021"


@dataclass(frozen=True)
class Config:
    mode: str
    api_key: str | None
    model: str = DEFAULT_MODEL
    recast_threshold: int = 8
    voicevox_url: str = DEFAULT_VOICEVOX_URL
    speaker_id: int = 3
    whisper_model: str = "small"
    level: str = "N4"
    topic: str | None = None
    sessions_dir: Path = Path("sessions")


def parse_args(argv: list[str], env: dict[str, str] | None = None) -> Config:
    env = os.environ if env is None else env
    p = argparse.ArgumentParser(prog="jvoice",
                                description="Práctica de japonés hablado.")
    p.add_argument("--mode", required=True, choices=["partner", "professor"],
                   help="partner: sin correcciones. professor: con correcciones.")
    p.add_argument("--model", default=DEFAULT_MODEL)
    p.add_argument("--recast-threshold", type=int, default=8,
                   help="Severidad mínima (1-10) para corregir en voz alta.")
    p.add_argument("--voicevox-url", default=DEFAULT_VOICEVOX_URL)
    p.add_argument("--speaker-id", type=int, default=3)
    p.add_argument("--whisper-model", default="small")
    p.add_argument("--level", default="N4")
    p.add_argument("--topic", default=None)
    p.add_argument("--sessions-dir", type=Path, default=Path("sessions"))
    args = p.parse_args(argv)

    if not 1 <= args.recast_threshold <= 10:
        p.error("--recast-threshold debe estar entre 1 y 10")

    return Config(
        mode=args.mode,
        api_key=env.get("GEMINI_API_KEY"),
        model=args.model,
        recast_threshold=args.recast_threshold,
        voicevox_url=args.voicevox_url,
        speaker_id=args.speaker_id,
        whisper_model=args.whisper_model,
        level=args.level,
        topic=args.topic,
        sessions_dir=args.sessions_dir,
    )
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pytest tests/test_config.py -v`
Expected: 6 passed

- [ ] **Step 5: Commit**

```bash
git add jvoice/config.py tests/test_config.py
git commit -m "feat: add configuration and CLI argument parsing"
```

---

### Task 3: Display/speech text splitting

**Files:**
- Create: `jvoice/text.py`
- Test: `tests/test_text.py`

**Interfaces:**
- Consumes: nothing
- Produces: `split_readings(annotated: str) -> tuple[str, str]` returning `(display_text, speech_text)`

**Why this exists:** the tutor is prompted to annotate kanji readings as 映画（えいが）. The terminal should show those, but VOICEVOX would read the parenthetical aloud, producing "eiga eiga". One function, two outputs, tested in isolation.

- [ ] **Step 1: Write the failing test**

Create `tests/test_text.py`:

```python
from jvoice.text import split_readings


def test_display_keeps_readings_speech_strips_them():
    display, speech = split_readings("どんな映画（えいが）を見（み）ましたか？")
    assert display == "どんな映画（えいが）を見（み）ましたか？"
    assert speech == "どんな映画を見ましたか？"


def test_text_without_readings_is_unchanged_in_both():
    display, speech = split_readings("そうですか。")
    assert display == "そうですか。"
    assert speech == "そうですか。"


def test_handles_ascii_parentheses_too():
    # The model does not always honour full-width parens.
    _, speech = split_readings("映画(えいが)を見ました")
    assert speech == "映画を見ました"


def test_multiple_readings_in_one_sentence():
    _, speech = split_readings("今日（きょう）は天気（てんき）がいいですね")
    assert speech == "今日は天気がいいですね"


def test_empty_string():
    assert split_readings("") == ("", "")
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pytest tests/test_text.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'jvoice.text'`

- [ ] **Step 3: Write the implementation**

Create `jvoice/text.py`:

```python
"""Splitting annotated tutor replies into what is shown and what is spoken."""
import re

# Full-width and ASCII parentheses, non-greedy so adjacent groups stay separate.
_READING = re.compile(r"[（(][^）)]*[）)]")


def split_readings(annotated: str) -> tuple[str, str]:
    """Return (display_text, speech_text).

    The tutor annotates kanji readings as 映画（えいが）. The terminal shows
    them; VOICEVOX must not, or it reads each word twice.
    """
    return annotated, _READING.sub("", annotated)
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pytest tests/test_text.py -v`
Expected: 5 passed

- [ ] **Step 5: Commit**

```bash
git add jvoice/text.py tests/test_text.py
git commit -m "feat: split annotated replies into display and speech text"
```

---

### Task 4: VOICEVOX client

**Files:**
- Create: `jvoice/speech/__init__.py`, `jvoice/speech/voicevox.py`
- Test: `tests/test_voicevox.py`

**Interfaces:**
- Consumes: `Mora`, `AccentPhrase`, `ReferenceProsody` from `jvoice.models`
- Produces: `VoicevoxClient(base_url: str, speaker_id: int, session=None)` with `audio_query(text) -> dict`, `prosody(text) -> ReferenceProsody`, `synthesize(text) -> bytes`, `is_available() -> bool`

**Critical detail:** AivisSpeech (unlike VOICEVOX) includes punctuation as moras whose `vowel` is `"pau"`. These must be filtered out of prosody, or the mora alignment in the future pronunciation module is offset by the number of commas in the sentence.

- [ ] **Step 1: Write the failing test**

Create `tests/test_voicevox.py`:

```python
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pytest tests/test_voicevox.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'jvoice.speech'`

- [ ] **Step 3: Write the implementation**

Create `jvoice/speech/__init__.py` (empty) and `jvoice/speech/voicevox.py`:

```python
"""Client for a local VOICEVOX or AivisSpeech engine.

The engine serves two purposes: it speaks the tutor's replies, and its
/audio_query response carries the reference pitch-accent data that the
pronunciation analyser will diff learner audio against. Using it for prosody
avoids depending on pyopenjtalk, which does not build reliably on Windows.
"""
from __future__ import annotations

import requests

from jvoice.models import AccentPhrase, Mora, ReferenceProsody

TIMEOUT = 30


class VoicevoxClient:
    def __init__(self, base_url: str, speaker_id: int, session=None) -> None:
        self.base_url = base_url.rstrip("/")
        self.speaker_id = speaker_id
        self.session = session or requests.Session()

    def is_available(self) -> bool:
        try:
            r = self.session.get(f"{self.base_url}/version", timeout=5)
            r.raise_for_status()
            return True
        except Exception:
            return False

    def audio_query(self, text: str) -> dict:
        r = self.session.post(
            f"{self.base_url}/audio_query",
            params={"text": text, "speaker": self.speaker_id},
            timeout=TIMEOUT,
        )
        r.raise_for_status()
        return r.json()

    def prosody(self, text: str) -> ReferenceProsody:
        return self._parse_prosody(self.audio_query(text))

    def synthesize(self, text: str) -> bytes:
        query = self.audio_query(text)
        r = self.session.post(
            f"{self.base_url}/synthesis",
            params={"speaker": self.speaker_id},
            json=query,
            timeout=TIMEOUT,
        )
        r.raise_for_status()
        return r.content

    @staticmethod
    def _parse_prosody(query: dict) -> ReferenceProsody:
        phrases = []
        for raw in query.get("accent_phrases", []):
            moras = tuple(
                Mora(text=m["text"], consonant=m.get("consonant"), vowel=m["vowel"])
                for m in raw.get("moras", [])
                if m.get("vowel") != "pau"
            )
            if moras:
                phrases.append(AccentPhrase(moras=moras, accent=raw["accent"]))
        return ReferenceProsody(phrases=tuple(phrases))
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pytest tests/test_voicevox.py -v`
Expected: 5 passed

- [ ] **Step 5: Commit**

```bash
git add jvoice/speech/ tests/test_voicevox.py
git commit -m "feat: add VOICEVOX client for synthesis and reference prosody"
```

---

### Task 5: Audio capture and playback

**Files:**
- Create: `jvoice/audio/__init__.py`, `jvoice/audio/capture.py`, `jvoice/audio/playback.py`
- Test: `tests/test_capture.py`

**Interfaces:**
- Consumes: `AudioTurn` from `jvoice.models`
- Produces: `Recorder(sample_rate: int = 16000, stream_factory=None)` with `record_until(stop_predicate) -> AudioTurn`; `pcm_to_wav(pcm: bytes, sample_rate: int) -> bytes`; `play_wav(data: bytes) -> None`; `list_input_devices() -> list[str]`

**Design note:** `sounddevice` is injected as `stream_factory` so the accumulation logic is testable with no microphone. Keep `capture.py` thin — hardware I/O is the least testable surface in the project.

- [ ] **Step 1: Write the failing test**

Create `tests/test_capture.py`:

```python
import wave
import io
from jvoice.audio.capture import Recorder, pcm_to_wav


class FakeStream:
    """Feeds a fixed list of PCM chunks to the recorder's callback."""

    def __init__(self, chunks, callback):
        self.chunks = chunks
        self.callback = callback
        self.started = False
        self.stopped = False

    def __enter__(self):
        self.started = True
        for chunk in self.chunks:
            self.callback(chunk)
        return self

    def __exit__(self, *exc):
        self.stopped = True
        return False


def test_recorder_accumulates_chunks_into_one_audio_turn():
    chunks = [b"\x01\x02" * 100, b"\x03\x04" * 100]

    def factory(callback, sample_rate):
        return FakeStream(chunks, callback)

    recorder = Recorder(sample_rate=16000, stream_factory=factory)
    turn = recorder.record_until(lambda: True)
    assert turn.pcm == chunks[0] + chunks[1]
    assert turn.sample_rate == 16000


def test_recorder_closes_the_stream():
    stream_ref = {}

    def factory(callback, sample_rate):
        stream_ref["s"] = FakeStream([b"\x00\x00"], callback)
        return stream_ref["s"]

    Recorder(stream_factory=factory).record_until(lambda: True)
    assert stream_ref["s"].stopped is True


def test_pcm_to_wav_produces_a_readable_wave_file():
    pcm = b"\x00\x01" * 1600
    data = pcm_to_wav(pcm, sample_rate=16000)
    with wave.open(io.BytesIO(data), "rb") as w:
        assert w.getnchannels() == 1
        assert w.getsampwidth() == 2
        assert w.getframerate() == 16000
        assert w.readframes(w.getnframes()) == pcm


def test_empty_recording_still_produces_valid_wav():
    data = pcm_to_wav(b"", sample_rate=16000)
    with wave.open(io.BytesIO(data), "rb") as w:
        assert w.getnframes() == 0
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pytest tests/test_capture.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'jvoice.audio'`

- [ ] **Step 3: Write the implementation**

Create `jvoice/audio/__init__.py` (empty) and `jvoice/audio/capture.py`:

```python
"""Microphone capture.

Press-to-start / press-to-stop, not hold-to-talk: a terminal receives no
key-up event, so hold-to-talk cannot be implemented outside a GUI.

sounddevice is injected via stream_factory so the accumulation logic is
testable without a microphone.
"""
from __future__ import annotations

import io
import wave
from collections.abc import Callable

from jvoice.models import AudioTurn

SAMPLE_RATE = 16000  # what Whisper expects


def _sounddevice_stream(callback, sample_rate):
    import sounddevice as sd

    def _cb(indata, frames, time_info, status):
        callback(bytes(indata))

    return sd.RawInputStream(
        samplerate=sample_rate, channels=1, dtype="int16", callback=_cb
    )


class Recorder:
    def __init__(self, sample_rate: int = SAMPLE_RATE, stream_factory=None) -> None:
        self.sample_rate = sample_rate
        self.stream_factory = stream_factory or _sounddevice_stream

    def record_until(self, stop_predicate: Callable[[], bool]) -> AudioTurn:
        """Record until stop_predicate() returns True."""
        chunks: list[bytes] = []
        stream = self.stream_factory(chunks.append, self.sample_rate)
        with stream:
            while not stop_predicate():
                pass
        return AudioTurn(pcm=b"".join(chunks), sample_rate=self.sample_rate)


def pcm_to_wav(pcm: bytes, sample_rate: int) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sample_rate)
        w.writeframes(pcm)
    return buf.getvalue()


def list_input_devices() -> list[str]:
    import sounddevice as sd

    return [
        f"{i}: {d['name']}"
        for i, d in enumerate(sd.query_devices())
        if d["max_input_channels"] > 0
    ]
```

Create `jvoice/audio/playback.py`:

```python
"""Audio playback for synthesized tutor replies."""
from __future__ import annotations

import io
import wave


def play_wav(data: bytes) -> None:
    import numpy as np
    import sounddevice as sd

    with wave.open(io.BytesIO(data), "rb") as w:
        frames = w.readframes(w.getnframes())
        rate = w.getframerate()
        channels = w.getnchannels()
    audio = np.frombuffer(frames, dtype=np.int16)
    if channels > 1:
        audio = audio.reshape(-1, channels)
    sd.play(audio, rate)
    sd.wait()
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pytest tests/test_capture.py -v`
Expected: 4 passed

- [ ] **Step 5: Commit**

```bash
git add jvoice/audio/ tests/test_capture.py
git commit -m "feat: add microphone capture and WAV playback"
```

---

### Task 6: Whisper transcription

**Files:**
- Create: `jvoice/asr/__init__.py`, `jvoice/asr/whisper.py`
- Test: `tests/test_whisper.py`

**Interfaces:**
- Consumes: `AudioTurn`, `Transcript` from `jvoice.models`; `pcm_to_wav` from `jvoice.audio.capture`
- Produces: `WhisperTranscriber(model_name: str = "small", model=None)` with `transcribe(turn: AudioTurn) -> Transcript`; `is_probably_silence(turn: AudioTurn) -> bool`

**Design note:** the model is injectable so tests never download weights. Silence detection happens before transcription — the spec requires never sending an empty turn to Gemini.

- [ ] **Step 1: Write the failing test**

Create `tests/test_whisper.py`:

```python
from jvoice.models import AudioTurn
from jvoice.asr.whisper import WhisperTranscriber, is_probably_silence


class FakeSegment:
    def __init__(self, text, avg_logprob):
        self.text = text
        self.avg_logprob = avg_logprob


class FakeModel:
    def __init__(self, segments):
        self.segments = segments
        self.calls = []

    def transcribe(self, path, **kwargs):
        self.calls.append((path, kwargs))
        return iter(self.segments), object()


def _loud_turn():
    # Alternating large-amplitude samples: clearly not silence.
    return AudioTurn(pcm=(b"\xff\x7f\x00\x80" * 4000), sample_rate=16000)


def test_transcribe_joins_segments_and_strips_whitespace():
    model = FakeModel([FakeSegment(" 昨日、", -0.2), FakeSegment("映画を見ました ", -0.4)])
    t = WhisperTranscriber(model=model)
    result = t.transcribe(_loud_turn())
    assert result.text == "昨日、映画を見ました"


def test_transcribe_averages_segment_logprobs():
    model = FakeModel([FakeSegment("あ", -0.2), FakeSegment("い", -0.6)])
    result = WhisperTranscriber(model=model).transcribe(_loud_turn())
    assert result.avg_logprob == -0.4


def test_transcribe_forces_japanese():
    # Left to auto-detect, learner Japanese is regularly misdetected as Chinese.
    model = FakeModel([FakeSegment("はい", -0.1)])
    WhisperTranscriber(model=model).transcribe(_loud_turn())
    assert model.calls[0][1]["language"] == "ja"


def test_empty_segment_list_yields_empty_text():
    model = FakeModel([])
    result = WhisperTranscriber(model=model).transcribe(_loud_turn())
    assert result.text == ""
    assert result.avg_logprob == 0.0


def test_silence_detected_for_near_zero_audio():
    assert is_probably_silence(AudioTurn(pcm=b"\x00\x00" * 8000, sample_rate=16000))


def test_silence_not_detected_for_loud_audio():
    assert not is_probably_silence(_loud_turn())


def test_very_short_recording_counts_as_silence():
    # A stray double-tap on SPACE produces a few milliseconds of audio.
    assert is_probably_silence(AudioTurn(pcm=b"\xff\x7f" * 10, sample_rate=16000))
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pytest tests/test_whisper.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'jvoice.asr'`

- [ ] **Step 3: Write the implementation**

Create `jvoice/asr/__init__.py` (empty) and `jvoice/asr/whisper.py`:

```python
"""Local speech-to-text via faster-whisper.

Note for the future pronunciation module: Whisper has an internal language
model that silently repairs learner mispronunciations into correct Japanese.
It is the right tool for "what did they mean" and the wrong tool for "what did
they actually say".
"""
from __future__ import annotations

import tempfile
from pathlib import Path

from jvoice.audio.capture import pcm_to_wav
from jvoice.models import AudioTurn, Transcript

MIN_DURATION_SECONDS = 0.3
SILENCE_RMS_THRESHOLD = 300  # int16 units


def is_probably_silence(turn: AudioTurn) -> bool:
    """True if the recording is too short or too quiet to be a real utterance."""
    if turn.duration_seconds < MIN_DURATION_SECONDS:
        return True
    import numpy as np

    samples = np.frombuffer(turn.pcm, dtype=np.int16).astype(np.float64)
    if samples.size == 0:
        return True
    rms = float(np.sqrt((samples**2).mean()))
    return rms < SILENCE_RMS_THRESHOLD


class WhisperTranscriber:
    def __init__(self, model_name: str = "small", model=None) -> None:
        self._model = model
        self._model_name = model_name

    @property
    def model(self):
        if self._model is None:
            from faster_whisper import WhisperModel

            self._model = WhisperModel(
                self._model_name, device="cpu", compute_type="int8"
            )
        return self._model

    def transcribe(self, turn: AudioTurn) -> Transcript:
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
            f.write(pcm_to_wav(turn.pcm, turn.sample_rate))
            path = Path(f.name)
        try:
            segments, _info = self.model.transcribe(
                str(path), language="ja", beam_size=5
            )
            segments = list(segments)
        finally:
            path.unlink(missing_ok=True)

        text = "".join(s.text for s in segments).strip()
        avg = (
            sum(s.avg_logprob for s in segments) / len(segments) if segments else 0.0
        )
        return Transcript(text=text, avg_logprob=avg, audio=turn)
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pytest tests/test_whisper.py -v`
Expected: 7 passed

- [ ] **Step 5: Commit**

```bash
git add jvoice/asr/ tests/test_whisper.py
git commit -m "feat: add local Whisper transcription with silence detection"
```

---

### Task 7: Gemini client with retry and backoff

**Files:**
- Create: `jvoice/brain/__init__.py`, `jvoice/brain/gemini.py`, `tests/fakes.py`
- Test: `tests/test_gemini.py`

**Interfaces:**
- Consumes: `Config` from `jvoice.config`
- Produces: `GeminiClient(api_key, model, sleep=time.sleep, client=None)` with `generate(system: str, contents: str, schema: dict | None = None) -> str`, `list_models() -> list[str]`; `RateLimited` exception; `FakeGemini` in `tests/fakes.py` with `queue(response)` and matching `generate` signature

- [ ] **Step 1: Write the failing test**

Create `tests/fakes.py`:

```python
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
```

Create `tests/test_gemini.py`:

```python
import pytest
from jvoice.brain.gemini import GeminiClient, RateLimited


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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pytest tests/test_gemini.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'jvoice.brain'`

- [ ] **Step 3: Write the implementation**

Create `jvoice/brain/__init__.py` (empty) and `jvoice/brain/gemini.py`:

```python
"""Thin Gemini wrapper with retry on rate limiting.

The free tier's requests-per-minute limit is low enough that a professor-mode
session issuing two calls per turn will hit it. Backoff is load-bearing, not
defensive decoration.
"""
from __future__ import annotations

import time


class RateLimited(RuntimeError):
    """Raised when the API kept rate limiting us after every retry."""


def _is_rate_limit(exc: Exception) -> bool:
    text = str(exc).lower()
    return "429" in text or "resource_exhausted" in text or "quota" in text


class GeminiClient:
    def __init__(
        self,
        api_key: str,
        model: str,
        client=None,
        sleep=time.sleep,
        max_retries: int = 4,
    ) -> None:
        self.model = model
        self.sleep = sleep
        self.max_retries = max_retries
        self._client = client
        self._api_key = api_key

    @property
    def client(self):
        if self._client is None:
            from google import genai

            self._client = genai.Client(api_key=self._api_key)
        return self._client

    def list_models(self) -> list[str]:
        return [m.name.removeprefix("models/") for m in self.client.models.list()]

    def generate(self, system: str, contents: str, schema: dict | None = None) -> str:
        from google.genai import types

        config = types.GenerateContentConfig(system_instruction=system)
        if schema is not None:
            config.response_mime_type = "application/json"
            config.response_schema = schema

        delay = 2.0
        for attempt in range(self.max_retries):
            try:
                response = self.client.models.generate_content(
                    model=self.model, contents=contents, config=config
                )
                return response.text
            except Exception as exc:
                if not _is_rate_limit(exc):
                    raise
                if attempt == self.max_retries - 1:
                    raise RateLimited(
                        "Gemini sigue limitando las peticiones. Esperá un minuto."
                    ) from exc
                self.sleep(delay)
                delay *= 2
        raise AssertionError("unreachable")
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pytest tests/test_gemini.py -v`
Expected: 7 passed

- [ ] **Step 5: Commit**

```bash
git add jvoice/brain/ tests/fakes.py tests/test_gemini.py
git commit -m "feat: add Gemini client with rate-limit backoff"
```

---

### Task 8: Prompts and reply generation

**Files:**
- Create: `jvoice/brain/prompts.py`, `jvoice/brain/reply.py`, `jvoice/session.py`
- Test: `tests/test_reply.py`, `tests/test_session.py`

**Interfaces:**
- Consumes: `GeminiClient.generate`, `Turn`, `SessionLog` from `jvoice.models`, `split_readings` from `jvoice.text`
- Produces: `conversation_system_prompt(level: str, topic: str | None) -> str`; `ReplyGenerator(gemini)` with `reply(history: list[Turn], learner_text: str) -> tuple[str, str]` returning `(display_text, speech_text)`; `Session(config)` with `.log`, `.add_turn(...)`, `.recent(n)`, `.transcript_for_prompt()`

- [ ] **Step 1: Write the failing test**

Create `tests/test_session.py`:

```python
from jvoice.config import parse_args
from jvoice.models import Turn
from jvoice.session import Session, MAX_VERBATIM_TURNS


def _cfg(mode="partner"):
    return parse_args(["--mode", mode], env={"GEMINI_API_KEY": "k"})


def test_new_session_has_no_turns():
    s = Session(_cfg())
    assert s.log.turns == []
    assert s.log.mode == "partner"


def test_add_turn_appends_to_log():
    s = Session(_cfg())
    s.add_turn("こんにちは", "こんにちは！", [])
    assert len(s.log.turns) == 1
    assert s.log.turns[0].learner_text == "こんにちは"


def test_recent_returns_only_the_last_n_turns():
    s = Session(_cfg())
    for i in range(20):
        s.add_turn(f"L{i}", f"T{i}", [])
    recent = s.recent(3)
    assert len(recent) == 3
    assert recent[-1].learner_text == "L19"


def test_prompt_transcript_is_capped_to_max_verbatim_turns():
    # Free-tier token limits make context trimming load-bearing.
    s = Session(_cfg())
    for i in range(MAX_VERBATIM_TURNS + 10):
        s.add_turn(f"L{i}", f"T{i}", [])
    text = s.transcript_for_prompt()
    assert "L0" not in text
    assert f"L{MAX_VERBATIM_TURNS + 9}" in text


def test_prompt_transcript_labels_speakers():
    s = Session(_cfg())
    s.add_turn("おはよう", "おはようございます", [])
    text = s.transcript_for_prompt()
    assert "学習者: おはよう" in text
    assert "先生: おはようございます" in text
```

Create `tests/test_reply.py`:

```python
from jvoice.brain.prompts import conversation_system_prompt
from jvoice.brain.reply import ReplyGenerator, translate_to_spanish
from tests.fakes import FakeGemini


def test_reply_returns_display_and_speech_variants():
    gemini = FakeGemini(["どんな映画（えいが）を見（み）ましたか？"])
    display, speech = ReplyGenerator(gemini).reply("", "映画を見ました")
    assert display == "どんな映画（えいが）を見（み）ましたか？"
    assert speech == "どんな映画を見ましたか？"


def test_reply_sends_learner_text_to_the_model():
    gemini = FakeGemini(["はい"])
    ReplyGenerator(gemini).reply("", "こんにちは")
    assert "こんにちは" in gemini.calls[0]["contents"]


def test_reply_includes_prior_history_when_present():
    gemini = FakeGemini(["はい"])
    ReplyGenerator(gemini).reply("学習者: 最初\n先生: そうですか", "次")
    assert "最初" in gemini.calls[0]["contents"]


def test_reply_strips_surrounding_whitespace():
    gemini = FakeGemini(["  そうですね。  "])
    display, _ = ReplyGenerator(gemini).reply("", "はい")
    assert display == "そうですね。"


def test_translate_returns_spanish_text():
    gemini = FakeGemini(["¿Qué película viste?"])
    assert translate_to_spanish(gemini, "どんな映画を見ましたか？") == "¿Qué película viste?"


def test_translate_asks_for_rioplatense():
    gemini = FakeGemini(["hola"])
    translate_to_spanish(gemini, "こんにちは")
    assert "rioplatense" in gemini.calls[0]["system"].lower()


def test_system_prompt_states_the_level_and_sentence_cap():
    prompt = conversation_system_prompt(level="N4", topic=None)
    assert "N4" in prompt
    # An unconstrained tutor monologues, which leaves nothing to practise against.
    assert "2" in prompt and "3" in prompt


def test_system_prompt_includes_topic_when_given():
    assert "旅行" in conversation_system_prompt(level="N4", topic="旅行")


def test_system_prompt_requires_handing_the_turn_back():
    prompt = conversation_system_prompt(level="N4", topic=None)
    assert "質問" in prompt
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pytest tests/test_session.py tests/test_reply.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'jvoice.session'`

- [ ] **Step 3: Write the implementation**

Create `jvoice/session.py`:

```python
"""Conversation state and context trimming."""
from __future__ import annotations

from pathlib import Path

from jvoice.config import Config
from jvoice.models import Correction, SessionLog, Turn

MAX_VERBATIM_TURNS = 12
"""Turns kept verbatim in the prompt. Free-tier token limits make this a
correctness constraint, not an optimisation."""


class Session:
    def __init__(self, config: Config) -> None:
        self.config = config
        self.log = SessionLog(mode=config.mode, model=config.model)

    def add_turn(
        self,
        learner_text: str,
        tutor_text: str,
        corrections: list[Correction],
        audio_path: Path | None = None,
    ) -> Turn:
        turn = Turn(
            learner_text=learner_text,
            tutor_text=tutor_text,
            corrections=corrections,
            audio_path=audio_path,
        )
        self.log.turns.append(turn)
        return turn

    def recent(self, n: int) -> list[Turn]:
        return self.log.turns[-n:]

    def transcript_for_prompt(self) -> str:
        lines = []
        for turn in self.recent(MAX_VERBATIM_TURNS):
            lines.append(f"学習者: {turn.learner_text}")
            lines.append(f"先生: {turn.tutor_text}")
        return "\n".join(lines)
```

Create `jvoice/brain/prompts.py`:

```python
"""Prompt text.

Kept in one module so the wording is reviewable in isolation from the code
that sends it.
"""
from __future__ import annotations

CONVERSATION_SYSTEM = """\
あなたは日本語の会話相手です。相手はスペイン語（ウルグアイ）話者で、日本語能力は{level}です。

守ること:
1. 返事は必ず2〜3文まで。長く話さないこと。
2. {level}レベルの語彙と文法だけを使う。難しい言葉は避ける。
3. です・ます体で話す。
4. 必ず最後に質問をして、相手に話す番を返すこと。
5. 常用漢字より難しい漢字、または{level}より上の漢字には、
   全角かっこで読みを付ける。例: 映画（えいが）を見（み）ました。
6. 説明や翻訳はしない。自然な会話だけをする。
{topic_line}"""

TOPIC_LINE = "7. 今日の話題は「{topic}」です。そこから会話を始めてください。"


def conversation_system_prompt(level: str, topic: str | None) -> str:
    topic_line = TOPIC_LINE.format(topic=topic) if topic else ""
    return CONVERSATION_SYSTEM.format(level=level, topic_line=topic_line)
```

Create `jvoice/brain/reply.py`:

```python
"""Generates the tutor's spoken reply."""
from __future__ import annotations

from jvoice.brain.prompts import conversation_system_prompt
from jvoice.text import split_readings


class ReplyGenerator:
    def __init__(self, gemini, level: str = "N4", topic: str | None = None) -> None:
        self.gemini = gemini
        self.level = level
        self.topic = topic

    def reply(self, history_text: str, learner_text: str) -> tuple[str, str]:
        """Return (display_text, speech_text) for the tutor's next turn."""
        contents = (
            f"{history_text}\n学習者: {learner_text}\n先生:"
            if history_text
            else f"学習者: {learner_text}\n先生:"
        )
        raw = self.gemini.generate(
            system=conversation_system_prompt(self.level, self.topic),
            contents=contents,
        )
        return split_readings(raw.strip())


TRANSLATE_SYSTEM = (
    "Traducí la frase japonesa al español rioplatense (Uruguay), con voseo. "
    "Devolvé solo la traducción, sin explicaciones ni comillas."
)


def translate_to_spanish(gemini, japanese_text: str) -> str:
    """On-demand translation for the [T] key.

    Deliberately a separate call, not part of the reply: automatic translation
    removes the comprehension work the tool exists to create.
    """
    return gemini.generate(system=TRANSLATE_SYSTEM, contents=japanese_text).strip()
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pytest tests/test_session.py tests/test_reply.py -v`
Expected: 14 passed

- [ ] **Step 5: Commit**

```bash
git add jvoice/session.py jvoice/brain/prompts.py jvoice/brain/reply.py tests/
git commit -m "feat: add conversation prompts, reply generation, session state"
```

---

### Task 9: Preflight checks and pronunciation stub

**Files:**
- Create: `jvoice/preflight.py`, `jvoice/coach/__init__.py`, `jvoice/coach/pronunciation.py`
- Test: `tests/test_preflight.py`

**Interfaces:**
- Consumes: `Config`, `VoicevoxClient`, `GeminiClient`
- Produces: `CheckResult(name: str, ok: bool, message: str, fatal: bool)`; `run_preflight(config, voicevox, gemini, devices_fn) -> list[CheckResult]`; `PronunciationAnalyzer` with `analyze(audio, reference_prosody) -> list[Correction]` returning `[]`

**Design note:** VOICEVOX being down is non-fatal — the spec requires degrading to text-only rather than dying. A missing API key is fatal, since nothing works without the brain.

- [ ] **Step 1: Write the failing test**

Create `tests/test_preflight.py`:

```python
from jvoice.config import parse_args
from jvoice.preflight import run_preflight
from tests.fakes import FakeVoicevox


class FakeGeminiModels:
    def __init__(self, models):
        self._models = models

    def list_models(self):
        return self._models


def _cfg(**kw):
    argv = ["--mode", "partner"]
    for k, v in kw.items():
        argv += [f"--{k.replace('_', '-')}", str(v)]
    return parse_args(argv, env={"GEMINI_API_KEY": "k"})


def _results(cfg, voicevox, gemini, devices=("0: Mic",)):
    return {r.name: r for r in run_preflight(cfg, voicevox, gemini, lambda: list(devices))}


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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pytest tests/test_preflight.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'jvoice.preflight'`

- [ ] **Step 3: Write the implementation**

Create `jvoice/preflight.py`:

```python
"""Startup checks.

Three external dependencies means a failure six minutes into a conversation is
likely unless they are verified up front. Messages are learner-facing and in
Rioplatense Spanish.
"""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class CheckResult:
    name: str
    ok: bool
    message: str
    fatal: bool


def run_preflight(config, voicevox, gemini, devices_fn) -> list[CheckResult]:
    results: list[CheckResult] = []

    devices = devices_fn()
    results.append(CheckResult(
        name="microphone",
        ok=bool(devices),
        message=(f"Micrófono detectado ({devices[0]})" if devices
                 else "No se encontró ningún micrófono de entrada."),
        fatal=not devices,
    ))

    available = voicevox.is_available()
    results.append(CheckResult(
        name="voicevox",
        ok=available,
        message=("Motor de voz conectado." if available else
                 f"No se pudo conectar a VOICEVOX en {config.voicevox_url}. "
                 "Abrí VOICEVOX o AivisSpeech. Seguimos en modo solo texto."),
        fatal=False,
    ))

    has_key = bool(config.api_key)
    results.append(CheckResult(
        name="gemini_key",
        ok=has_key,
        message=("Clave de Gemini encontrada." if has_key else
                 "Falta GEMINI_API_KEY. Conseguí una en "
                 "https://aistudio.google.com/apikey y ponela en el entorno."),
        fatal=not has_key,
    ))

    if has_key:
        try:
            models = gemini.list_models()
        except Exception as exc:
            results.append(CheckResult(
                name="model", ok=False,
                message=f"No se pudo consultar la lista de modelos: {exc}",
                fatal=True,
            ))
        else:
            ok = config.model in models
            flash = [m for m in models if "flash" in m]
            results.append(CheckResult(
                name="model", ok=ok,
                message=("Modelo disponible." if ok else
                         f"El modelo '{config.model}' no existe. "
                         f"Disponibles: {', '.join(flash) or ', '.join(models)}"),
                fatal=not ok,
            ))

    return results
```

Create `jvoice/coach/__init__.py` (empty) and `jvoice/coach/pronunciation.py`:

```python
"""Pronunciation analysis.

Deliberately a stub. The interface exists now so the CLI and report consume
`list[Correction]` from day one; the analyser lands in its own plan once the
conversation tool is in real use and there is recorded learner audio to tune
thresholds against.

See the spec's "Pronunciation module (phase 2)" section for the design:
segmental accuracy via an LM-free CTC pass, pitch accent via F0 compared to
VOICEVOX reference prosody, with Rioplatense-specific targeting.
"""
from __future__ import annotations

from jvoice.models import AudioTurn, Correction, ReferenceProsody


class PronunciationAnalyzer:
    def analyze(
        self, audio: AudioTurn, reference: ReferenceProsody
    ) -> list[Correction]:
        return []
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pytest tests/test_preflight.py -v`
Expected: 6 passed

- [ ] **Step 5: Commit**

```bash
git add jvoice/preflight.py jvoice/coach/ tests/test_preflight.py
git commit -m "feat: add preflight checks and pronunciation analyzer stub"
```

---

### Task 10: The CLI loop — partner mode end to end

**Files:**
- Create: `jvoice/cli.py`
- Test: `tests/test_cli_loop.py`

**Interfaces:**
- Consumes: everything above
- Produces: `run_turn(deps, session, learner_text) -> TurnResult`; `TurnResult(display_text, speech_text, corrections, spoken_recasts)`; `Deps` container holding `reply_generator, analyst, voicevox, config`; `main(argv=None) -> int`

**Milestone:** at the end of this task the tool holds a real spoken conversation in partner mode.

**Design note:** `run_turn` contains all the per-turn logic and is fully testable with fakes. `cli.py`'s untestable part is confined to key handling and the outer `while` loop.

- [ ] **Step 1: Write the failing test**

Create `tests/test_cli_loop.py`:

```python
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
    cfg = parse_args(["--mode", "professor", "--recast-threshold", "5"],
                     env={"GEMINI_API_KEY": "k"})
    deps = Deps(config=cfg,
                reply_generator=ReplyGenerator(FakeGemini(["はい。"])),
                analyst=RecordingAnalyst([_correction(6)]),
                voicevox=FakeVoicevox())
    result = run_turn(deps, Session(cfg), "行きます")
    assert result.spoken_recasts == ["行きましたね"]
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pytest tests/test_cli_loop.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'jvoice.cli'`

- [ ] **Step 3: Write the implementation**

Create `jvoice/cli.py`:

```python
"""Terminal loop.

Everything testable lives in run_turn. What remains here is key handling and
the outer loop, which cannot be tested without a microphone and a keyboard.
"""
from __future__ import annotations

import sys
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field

from jvoice.audio.capture import Recorder, list_input_devices
from jvoice.audio.playback import play_wav
from jvoice.asr.whisper import WhisperTranscriber, is_probably_silence
from jvoice.brain.gemini import GeminiClient, RateLimited
from jvoice.brain.reply import ReplyGenerator, translate_to_spanish
from jvoice.config import Config, parse_args
from jvoice.models import Correction
from jvoice.preflight import run_preflight
from jvoice.session import Session
from jvoice.speech.voicevox import VoicevoxClient


@dataclass
class Deps:
    config: Config
    reply_generator: object
    voicevox: object
    analyst: object | None = None


@dataclass
class TurnResult:
    display_text: str
    speech_text: str
    corrections: list[Correction] = field(default_factory=list)
    spoken_recasts: list[str] = field(default_factory=list)


def run_turn(deps: Deps, session: Session, learner_text: str) -> TurnResult:
    """One full exchange: analyse (professor only), reply, speak, log.

    The analyst and the reply are independent, so they run concurrently and
    the analysis costs no extra latency. Total request count is unchanged, so
    this adds no rate-limit pressure — only overlap.
    """
    history = session.transcript_for_prompt()
    analysing = deps.config.mode == "professor" and deps.analyst is not None

    with ThreadPoolExecutor(max_workers=2) as pool:
        analyst_future = (
            pool.submit(deps.analyst.analyze, learner_text, history)
            if analysing else None
        )
        reply_future = pool.submit(deps.reply_generator.reply, history, learner_text)

        display, speech = reply_future.result()
        corrections: list[Correction] = []
        if analyst_future is not None:
            try:
                corrections = analyst_future.result()
            except Exception as exc:
                # A failed analysis must never take the conversation down.
                print(f"  (sin correcciones este turno: {exc})", file=sys.stderr)

    recasts = [
        c.recast for c in corrections
        if c.recast and c.severity >= deps.config.recast_threshold
    ]

    if recasts:
        prefix = " ".join(recasts)
        display = f"{prefix} {display}"
        speech = f"{prefix} {speech}"

    speak(deps, speech)
    session.add_turn(learner_text, display, corrections)
    return TurnResult(display, speech, corrections, recasts)


def _wait_for_key(valid: str) -> str:
    """Block until one of `valid` is pressed. Returns the lowercased key."""
    import msvcrt

    while True:
        if msvcrt.kbhit():
            key = msvcrt.getwch().lower()
            if key in valid:
                return key


def speak(deps: Deps, text: str) -> None:
    """Synthesize and play, degrading silently if the engine is unavailable."""
    if not text or not deps.voicevox.is_available():
        return
    try:
        play_wav(deps.voicevox.synthesize(text))
    except Exception as exc:
        print(f"  (sin audio: {exc})", file=sys.stderr)


def main(argv: list[str] | None = None) -> int:
    config = parse_args(sys.argv[1:] if argv is None else argv)
    voicevox = VoicevoxClient(config.voicevox_url, config.speaker_id)
    gemini = GeminiClient(config.api_key or "", config.model)

    print("Verificando...")
    fatal = False
    for check in run_preflight(config, voicevox, gemini, list_input_devices):
        mark = "OK " if check.ok else ("!! " if check.fatal else " * ")
        print(f"  {mark}{check.message}")
        fatal = fatal or (check.fatal and not check.ok)
    if fatal:
        print("\nNo se puede seguir. Arreglá lo de arriba y probá de nuevo.")
        return 1

    session = Session(config)
    deps = Deps(
        config=config,
        reply_generator=ReplyGenerator(gemini, config.level, config.topic),
        voicevox=voicevox,
        analyst=None,  # wired in Task 11
    )
    recorder = Recorder()
    transcriber = WhisperTranscriber(config.whisper_model)

    print(f"\nModo: {config.mode}. ESPACIO graba, ESPACIO otra vez envía.\n")
    last = TurnResult("", "")

    try:
        while True:
            print("  [ESPACIO] hablar   [T] traducción   [R] repetir   [Q] salir")
            key = _wait_for_key(" trq")

            if key == "q":
                break
            if key == "r":
                speak(deps, last.speech_text)
                continue
            if key == "t":
                if last.display_text:
                    try:
                        print(f"  ▸ {translate_to_spanish(gemini, last.speech_text)}\n")
                    except RateLimited as exc:
                        print(f"  {exc}\n")
                continue

            print("  ● grabando... [ESPACIO] para enviar")
            pressed = {"stop": False}

            def stop() -> bool:
                import msvcrt
                if msvcrt.kbhit() and msvcrt.getwch() == " ":
                    pressed["stop"] = True
                return pressed["stop"]

            turn = recorder.record_until(stop)
            if is_probably_silence(turn):
                print("  すみません、もう一度。\n")
                continue

            transcript = transcriber.transcribe(turn)
            if not transcript.text:
                print("  すみません、もう一度。\n")
                continue

            print(f"  あなた ▸ {transcript.text}")
            try:
                last = run_turn(deps, session, transcript.text)
            except RateLimited as exc:
                print(f"  {exc}\n")
                continue
            print(f"  せんせい ▸ {last.display_text}\n")
    except KeyboardInterrupt:
        pass

    print("\n\nじゃあ、またね。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pytest tests/test_cli_loop.py -v`
Expected: 12 passed

- [ ] **Step 5: Run the whole suite**

Run: `pytest -v`
Expected: all tests pass, with VOICEVOX stopped and no API key set

- [ ] **Step 6: Manual smoke test**

Start VOICEVOX or AivisSpeech, set `GEMINI_API_KEY`, then run:

```bash
python -m jvoice.cli --mode partner --topic 週末
```

Expected: preflight all-OK, SPACE records, your Japanese appears as text, the tutor replies in 2–3 sentences and speaks aloud.

- [ ] **Step 7: Commit**

```bash
git add jvoice/cli.py tests/test_cli_loop.py
git commit -m "feat: add terminal loop; partner mode works end to end"
```

---

### Task 11: The analyst — professor mode

**Files:**
- Create: `jvoice/brain/analyst.py`
- Modify: `jvoice/brain/prompts.py` (add `ANALYST_SYSTEM`), `jvoice/cli.py` (wire the analyst into `main`)
- Test: `tests/test_analyst.py`

**Interfaces:**
- Consumes: `GeminiClient.generate(system, contents, schema)`, `Correction`
- Produces: `CORRECTION_SCHEMA` (dict); `Analyst(gemini, level)` with `analyze(learner_text: str, history_text: str) -> list[Correction]`

**Design note:** severity bands are stated explicitly in the prompt. An unanchored 1–10 range drifts badly between calls, which would make `--recast-threshold` meaningless.

- [ ] **Step 1: Write the failing test**

Create `tests/test_analyst.py`:

```python
import json
from jvoice.brain.analyst import Analyst, CORRECTION_SCHEMA
from jvoice.brain.prompts import ANALYST_SYSTEM
from tests.fakes import FakeGemini


def _payload(items):
    return json.dumps(items, ensure_ascii=False)


def test_parses_corrections_from_json():
    gemini = FakeGemini([_payload([{
        "kind": "grammar",
        "original": "映画を見に行きます",
        "corrected": "映画を見に行きました",
        "explanation": "Hablabas de ayer, asi que va en pasado.",
        "severity": 7,
        "recast": "行きましたね",
    }])])
    out = Analyst(gemini).analyze("昨日、映画を見に行きます", "")
    assert len(out) == 1
    assert out[0].kind == "grammar"
    assert out[0].severity == 7


def test_empty_list_when_nothing_is_wrong():
    assert Analyst(FakeGemini([_payload([])])).analyze("こんにちは", "") == []


def test_malformed_json_yields_no_corrections_instead_of_crashing():
    # A bad analyst response must never take the conversation down with it.
    assert Analyst(FakeGemini(["not json at all"])).analyze("はい", "") == []


def test_invalid_items_are_dropped_but_valid_ones_survive():
    gemini = FakeGemini([_payload([
        {"kind": "nonsense", "original": "a", "corrected": "b",
         "explanation": "c", "severity": 5},
        {"kind": "naturalness", "original": "d", "corrected": "e",
         "explanation": "f", "severity": 3},
    ])])
    out = Analyst(gemini).analyze("x", "")
    assert len(out) == 1
    assert out[0].kind == "naturalness"


def test_out_of_range_severity_is_clamped_not_rejected():
    gemini = FakeGemini([_payload([{
        "kind": "grammar", "original": "a", "corrected": "b",
        "explanation": "c", "severity": 47,
    }])])
    out = Analyst(gemini).analyze("x", "")
    assert out[0].severity == 10


def test_schema_is_sent_with_the_request():
    gemini = FakeGemini([_payload([])])
    Analyst(gemini).analyze("はい", "")
    assert gemini.calls[0]["schema"] == CORRECTION_SCHEMA


def test_prompt_anchors_the_severity_bands():
    # Without anchors a 1-10 scale drifts and --recast-threshold means nothing.
    assert "8" in ANALYST_SYSTEM and "10" in ANALYST_SYSTEM


def test_prompt_demands_rioplatense_explanations():
    assert "rioplatense" in ANALYST_SYSTEM.lower()
    assert "voseo" in ANALYST_SYSTEM.lower()
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pytest tests/test_analyst.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'jvoice.brain.analyst'`

- [ ] **Step 3: Add the analyst prompt**

Append to `jvoice/brain/prompts.py`:

```python
ANALYST_SYSTEM = """\
Sos un profesor de japonés. El alumno habla español rioplatense (Uruguay) y
está en nivel {level}. Vas a recibir una frase que dijo en japonés.

Devolvé una lista JSON de correcciones. Si la frase está bien, devolvé [].

Tipos de corrección (campo "kind"):
- "grammar": partículas, conjugación, tiempo verbal
- "naturalness": es correcto pero un japonés no lo diría así

Escala de severidad (campo "severity", de 1 a 10):
- 1-3: menor. Suena un poco raro, había una palabra mejor.
- 4-7: error real que igual se entiende. Partícula equivocada,
  tiempo verbal equivocado, registro inadecuado.
- 8-10: cambia el significado o impide entender. Verbo equivocado,
  negación mal puesta.

Reglas para las explicaciones:
- Escribí SIEMPRE en español rioplatense, con voseo ("fijate", "tenés",
  "acordate"). Nunca español neutro ni peninsular.
- Una o dos oraciones. Directo, sin sermones.

Campo "recast": solo si severity >= 8. Es la corrección hablada, en japonés,
muy corta, como la diría un profesor al pasar. Ejemplo: 「行きましたね」.
Si severity < 8, poné null.

No corrijas la pronunciación: no escuchás el audio, solo leés el texto.
"""
```

- [ ] **Step 4: Write the analyst**

Create `jvoice/brain/analyst.py`:

```python
"""Produces structured corrections for a learner turn.

Runs only in professor mode. A failure here must never take the conversation
down: a malformed response yields no corrections and the chat continues.
"""
from __future__ import annotations

import json

from jvoice.brain.prompts import ANALYST_SYSTEM
from jvoice.models import VALID_KINDS, Correction

CORRECTION_SCHEMA = {
    "type": "array",
    "items": {
        "type": "object",
        "properties": {
            "kind": {"type": "string", "enum": ["grammar", "naturalness"]},
            "original": {"type": "string"},
            "corrected": {"type": "string"},
            "explanation": {"type": "string"},
            "severity": {"type": "integer"},
            "recast": {"type": "string", "nullable": True},
        },
        "required": ["kind", "original", "corrected", "explanation", "severity"],
    },
}


class Analyst:
    def __init__(self, gemini, level: str = "N4") -> None:
        self.gemini = gemini
        self.level = level

    def analyze(self, learner_text: str, history_text: str) -> list[Correction]:
        contents = (
            f"Contexto de la conversación:\n{history_text}\n\n"
            f"Frase del alumno: {learner_text}"
            if history_text
            else f"Frase del alumno: {learner_text}"
        )
        raw = self.gemini.generate(
            system=ANALYST_SYSTEM.format(level=self.level),
            contents=contents,
            schema=CORRECTION_SCHEMA,
        )
        return self._parse(raw)

    @staticmethod
    def _parse(raw: str) -> list[Correction]:
        try:
            items = json.loads(raw)
        except (json.JSONDecodeError, TypeError):
            return []
        if not isinstance(items, list):
            return []

        out: list[Correction] = []
        for item in items:
            if not isinstance(item, dict):
                continue
            if item.get("kind") not in VALID_KINDS:
                continue
            try:
                severity = int(item["severity"])
            except (KeyError, TypeError, ValueError):
                continue
            severity = max(1, min(10, severity))
            try:
                out.append(Correction(
                    kind=item["kind"],
                    original=str(item["original"]),
                    corrected=str(item["corrected"]),
                    explanation=str(item["explanation"]),
                    severity=severity,
                    recast=item.get("recast") or None,
                ))
            except (KeyError, ValueError):
                continue
        return out
```

- [ ] **Step 5: Wire the analyst into the CLI**

In `jvoice/cli.py`, add the import:

```python
from jvoice.brain.analyst import Analyst
```

and replace the `analyst=None,  # wired in Task 11` line in `main` with:

```python
        analyst=Analyst(gemini, config.level) if config.mode == "professor" else None,
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `pytest tests/test_analyst.py tests/test_cli_loop.py -v`
Expected: 14 passed

- [ ] **Step 7: Add the golden-corrections suite (opt-in, hits the real API)**

The spec requires checking that real errors are actually *caught*. That needs a
live model, so it is opt-in and excluded from the default run. Assertions check
only that the error was found — never exact wording, since LLM phrasing varies
and exact-match assertions break on harmless rewording.

Add to `pyproject.toml` under `[tool.pytest.ini_options]`:

```toml
markers = ["live: hits the real Gemini API; run with -m live"]
addopts = "-m 'not live'"
```

Create `tests/test_golden_corrections.py`:

```python
"""Opt-in checks against the real API: pytest -m live

These verify the analyst catches real errors. They cost quota and are flaky by
nature, so they never run in the default suite.
"""
import os
import pytest

from jvoice.brain.analyst import Analyst
from jvoice.brain.gemini import GeminiClient
from jvoice.config import DEFAULT_MODEL

pytestmark = [
    pytest.mark.live,
    pytest.mark.skipif(not os.environ.get("GEMINI_API_KEY"),
                       reason="needs GEMINI_API_KEY"),
]


@pytest.fixture(scope="module")
def analyst():
    return Analyst(GeminiClient(os.environ["GEMINI_API_KEY"], DEFAULT_MODEL))


def _all_text(corrections):
    return " ".join(c.corrected + " " + c.explanation for c in corrections)


def test_catches_past_tense_error(analyst):
    out = analyst.analyze("昨日、映画を見に行きます", "")
    assert out, "no detectó el error de tiempo verbal"
    assert "行きました" in _all_text(out)


def test_catches_wrong_particle(analyst):
    out = analyst.analyze("私は学校に行きました。友達を会いました", "")
    assert out
    assert "友達に" in _all_text(out)


def test_correct_sentence_produces_no_corrections(analyst):
    # False positives destroy trust faster than misses do.
    assert analyst.analyze("今日はいい天気ですね", "") == []


def test_explanations_use_voseo(analyst):
    out = analyst.analyze("昨日、映画を見に行きます", "")
    text = _all_text(out).lower()
    assert any(v in text for v in ("fijate", "tenés", "acordate", "podés", "usá"))


def test_severity_stays_within_range(analyst):
    out = analyst.analyze("昨日、映画を見に行きます", "")
    assert all(1 <= c.severity <= 10 for c in out)
```

Run: `pytest -m live -v` (requires `GEMINI_API_KEY`)
Expected: 5 passed. If `test_correct_sentence_produces_no_corrections` fails,
the analyst prompt is over-eager — tighten it before continuing, because a
tutor that invents errors is worse than one that misses them.

Run: `pytest -v`
Expected: live tests deselected, everything else passes.

- [ ] **Step 8: Manual smoke test**

```bash
python -m jvoice.cli --mode professor --topic 週末
```

Expected: deliberately say 「昨日、映画を見に行きます」. A severity-8-or-above error produces a spoken recast before the reply; lower-severity ones stay silent.

- [ ] **Step 9: Commit**

```bash
git add jvoice/brain/analyst.py jvoice/brain/prompts.py jvoice/cli.py pyproject.toml tests/
git commit -m "feat: add analyst and professor mode with inline recasts"
```

---

### Task 12: Session persistence and Markdown report

**Files:**
- Create: `jvoice/coach/report.py`
- Modify: `jvoice/cli.py` (write the report on exit)
- Test: `tests/test_report.py`

**Interfaces:**
- Consumes: `SessionLog`, `Turn`, `Correction`
- Produces: `recurring_errors(log) -> list[tuple[str, int]]`; `render_report(log) -> str`; `save_session(log, sessions_dir) -> tuple[Path, Path]`

**Design note:** recurring errors lead the report. Four missed に/で is the diagnosis; the twelve one-off slips are not.

- [ ] **Step 1: Write the failing test**

Create `tests/test_report.py`:

```python
import json
from datetime import datetime
from jvoice.models import Correction, SessionLog, Turn
from jvoice.coach.report import recurring_errors, render_report, save_session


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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pytest tests/test_report.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'jvoice.coach.report'`

- [ ] **Step 3: Write the implementation**

Create `jvoice/coach/report.py`:

```python
"""End-of-session report.

Recurring errors lead: four missed に/で in one session is the diagnosis, the
twelve one-off slips are not. All learner-facing copy is Rioplatense Spanish.
"""
from __future__ import annotations

import json
from collections import Counter
from dataclasses import asdict
from pathlib import Path

from jvoice.models import SessionLog

MIN_OCCURRENCES = 2


def recurring_errors(log: SessionLog) -> list[tuple[str, int]]:
    counts = Counter(
        c.corrected for turn in log.turns for c in turn.corrections
    )
    return [(form, n) for form, n in counts.most_common() if n >= MIN_OCCURRENCES]


def render_report(log: SessionLog) -> str:
    all_corrections = [c for turn in log.turns for c in turn.corrections]
    stamp = log.started_at.strftime("%Y-%m-%d %H:%M")

    lines = [
        f"# Sesión del {stamp}",
        "",
        f"- Modo: **{log.mode}**",
        f"- Turnos: **{len(log.turns)}**",
        f"- Correcciones: **{len(all_corrections)}**",
        f"- Modelo: `{log.model}`",
        "",
    ]

    if not all_corrections:
        lines += ["Sesión sin correcciones.", ""]
    else:
        recurring = recurring_errors(log)
        if recurring:
            lines += ["## Errores que repetiste", "",
                      "Esto es lo importante. Lo de abajo son casos sueltos.", ""]
            lines += [f"- **{form}** — {n} veces" for form, n in recurring]
            lines.append("")

        lines += ["## Todas las correcciones", ""]
        for c in sorted(all_corrections, key=lambda c: -c.severity):
            lines += [
                f"### {c.corrected}  ·  severidad {c.severity}/10  ·  {c.kind}",
                "",
                f"- Dijiste: {c.original}",
                f"- Mejor: {c.corrected}",
                f"- {c.explanation}",
                "",
            ]

    vocab = sorted({turn.tutor_text for turn in log.turns if turn.tutor_text})
    if vocab:
        lines += ["## Lo que dijo el profesor", ""]
        lines += [f"- {line}" for line in vocab]
        lines.append("")

    return "\n".join(lines)


def save_session(log: SessionLog, sessions_dir: Path) -> tuple[Path, Path]:
    sessions_dir.mkdir(parents=True, exist_ok=True)
    stem = log.started_at.strftime("%Y-%m-%d-%H%M")

    payload = {
        "mode": log.mode,
        "model": log.model,
        "started_at": log.started_at.isoformat(),
        "turns": [
            {
                "learner_text": t.learner_text,
                "tutor_text": t.tutor_text,
                "timestamp": t.timestamp.isoformat(),
                "audio_path": str(t.audio_path) if t.audio_path else None,
                "corrections": [asdict(c) for c in t.corrections],
            }
            for t in log.turns
        ],
    }

    json_path = sessions_dir / f"{stem}.json"
    md_path = sessions_dir / f"{stem}.md"
    json_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2),
                         encoding="utf-8")
    md_path.write_text(render_report(log), encoding="utf-8")
    return json_path, md_path
```

- [ ] **Step 4: Write the report on exit**

In `jvoice/cli.py`, add the import:

```python
from jvoice.coach.report import recurring_errors, save_session
```

and replace the loop's exit block (`except KeyboardInterrupt: pass` through
`return 0`) with:

```python
    except KeyboardInterrupt:
        pass

    if session.log.turns:
        _json_path, md_path = save_session(session.log, config.sessions_dir)
        recurring = recurring_errors(session.log)
        if recurring:
            print("\n  Errores que repetiste:")
            for form, n in recurring[:5]:
                print(f"    {form} — {n} veces")
        print(f"\n  Informe: {md_path}")

    print("\nじゃあ、またね。")
    return 0
```

Both exits — `[Q]` and Ctrl+C — now write the report, since the loop `break`s
into the same tail.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pytest tests/test_report.py -v`
Expected: 8 passed

- [ ] **Step 6: Run the whole suite**

Run: `pytest -v`
Expected: all pass with no network, no API key, and VOICEVOX stopped

- [ ] **Step 7: Manual end-to-end test**

```bash
python -m jvoice.cli --mode professor --topic 食べ物
```

Speak several turns with deliberate particle errors, then Ctrl+C. Expected: recurring errors printed, report written to `sessions/`, explanations in voseo.

- [ ] **Step 8: Commit**

```bash
git add jvoice/coach/report.py jvoice/cli.py tests/test_report.py
git commit -m "feat: add session persistence and Markdown report"
```

---

## Deferred to a follow-up plan

The pronunciation analyser (spec section "Pronunciation module (phase 2)"). Its interface exists as `PronunciationAnalyzer.analyze(audio, reference) -> list[Correction]` and currently returns `[]`. Building it after real sessions exist means the confidence thresholds can be tuned against actual recordings rather than guessed, and `sessions/*.json` will already hold the audio paths needed for that.

Also deferred, and deliberately not built: cross-session analytics, progress tracking, and spaced repetition of past errors. The JSON logs make all three addable later without rework.
