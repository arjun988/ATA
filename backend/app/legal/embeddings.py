"""One explicit embedding space. Never substitute hashes or reshape vectors."""
from __future__ import annotations

import hashlib
import math
from typing import Literal

import httpx

from app.core.config import get_settings

EMBED_DIM = 384  # Changing the existing PostgreSQL dimension requires a migration.
EMBED_MODEL = "gemini-embedding-001"
PROFILE_ID = "google:gemini-embedding-001:384:retrieval:strip:l2:v1"
ENDPOINT = f"https://generativelanguage.googleapis.com/v1beta/models/{EMBED_MODEL}:embedContent"
Task = Literal["RETRIEVAL_QUERY", "RETRIEVAL_DOCUMENT"]


class EmbeddingUnavailable(RuntimeError):
    """Safe failure code; never includes keys, text, or provider response bodies."""

    def __init__(self, code: str):
        self.code = code
        super().__init__(f"Embedding unavailable: {code}")


def configuration_status() -> str:
    settings = get_settings()
    if settings.embedding_provider == "disabled":
        return "disabled"
    return "configured_not_probed" if settings.resolved_gemini_key else "missing_key"


def content_digest(value: str) -> str:
    return hashlib.sha256(value.strip().encode("utf-8")).hexdigest()


def normalize_vector(values) -> list[float]:
    try:
        if len(values) != EMBED_DIM or any(isinstance(v, (bool, str)) for v in values):
            raise ValueError()
        vector = [float(v) for v in values]
        norm = math.sqrt(sum(v * v for v in vector))
        if not all(math.isfinite(v) for v in vector) or not math.isfinite(norm) or norm <= 0:
            raise ValueError()
        return [v / norm for v in vector]
    except (TypeError, ValueError, OverflowError):
        raise EmbeddingUnavailable("invalid_vector") from None


def compatible_vector(chunk) -> list[float] | None:
    meta = chunk.meta or {}
    if (meta.get("embedding_profile") != PROFILE_ID
            or meta.get("embedding_content_sha256") != content_digest(chunk.content)
            or meta.get("embedding_task") != "RETRIEVAL_DOCUMENT"
            or chunk.embedding is None):
        return None
    try:
        return normalize_vector(chunk.embedding)
    except EmbeddingUnavailable:
        return None


def _request(value: str, task: Task, dim: int):
    status = configuration_status()
    if status != "configured_not_probed":
        raise EmbeddingUnavailable(status)
    if dim != EMBED_DIM or task not in ("RETRIEVAL_QUERY", "RETRIEVAL_DOCUMENT"):
        raise EmbeddingUnavailable("invalid_configuration")
    value = (value or "").strip()
    # A character cap is not a token guarantee. Provider rejection remains explicit.
    if not value or len(value) > 8000:
        raise EmbeddingUnavailable("invalid_input")
    return {"model": f"models/{EMBED_MODEL}", "content": {"parts": [{"text": value}]},
            "taskType": task, "outputDimensionality": EMBED_DIM}


def _response(response: httpx.Response) -> list[float]:
    if response.status_code != 200:
        raise EmbeddingUnavailable("provider_rejected")
    try:
        values = response.json()["embedding"]["values"]
    except (ValueError, KeyError, TypeError):
        raise EmbeddingUnavailable("invalid_response") from None
    return normalize_vector(values)


def embed_text(value: str, *, dim: int = EMBED_DIM, task: Task = "RETRIEVAL_DOCUMENT") -> list[float]:
    payload = _request(value, task, dim)
    settings = get_settings()
    try:
        with httpx.Client(timeout=settings.embedding_timeout_seconds) as client:
            return _response(client.post(ENDPOINT, headers={"x-goog-api-key": settings.resolved_gemini_key}, json=payload))
    except httpx.HTTPError:
        raise EmbeddingUnavailable("transport_error") from None


async def embed_text_async(value: str, *, dim: int = EMBED_DIM, task: Task = "RETRIEVAL_DOCUMENT") -> list[float]:
    payload = _request(value, task, dim)
    settings = get_settings()
    try:
        async with httpx.AsyncClient(timeout=settings.embedding_timeout_seconds) as client:
            return _response(await client.post(ENDPOINT, headers={"x-goog-api-key": settings.resolved_gemini_key}, json=payload))
    except httpx.HTTPError:
        raise EmbeddingUnavailable("transport_error") from None
