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
    # Prefer structured error information from the SDK.
    code = getattr(exc, "code", None)
    if code is not None:
        return code == 429

    status = getattr(exc, "status", None)
    if status is not None:
        return str(status).upper() == "RESOURCE_EXHAUSTED"

    # If neither structured attribute is present, fall back to substring matching
    # for plain exceptions (e.g., RuntimeError raised in tests).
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
                # response.text is None when the candidate was filtered
                # (SAFETY/RECITATION) or truncated with no parts. Callers are
                # promised a str, so absence of text is the empty string --
                # not an AttributeError three frames away.
                return response.text or ""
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
