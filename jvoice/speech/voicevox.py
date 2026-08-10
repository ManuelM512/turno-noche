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
        # Deliberately shorter than TIMEOUT: this is a reachability probe, run
        # at startup and again whenever we are about to speak. Waiting the full
        # synthesis timeout to learn the engine is not running would stall
        # preflight for half a minute on the commonest failure there is.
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
