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
