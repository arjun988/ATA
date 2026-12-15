"""Default test isolation: never inherit configured AI keys or send real email."""
import pytest
import httpx
from app.core.config import get_settings
from app.services import email_approval
from app.services.llm import LiteLLMProvider


@pytest.fixture(autouse=True)
def isolate_external_services(monkeypatch):
    settings = get_settings()
    for name in ("openai_api_key", "anthropic_api_key", "gemini_api_key", "google_api_key"):
        monkeypatch.setattr(settings, name, "")
    monkeypatch.setattr(settings, "llm_web_search", False)
    monkeypatch.setattr(settings, "embedding_provider", "disabled")
    monkeypatch.setattr(settings, "vault_semantic_search_enabled", False)
    monkeypatch.setattr(settings, "vault_answers_enabled", False)
    monkeypatch.setattr(settings, "studio_assistance_enabled", False)
    monkeypatch.setattr(settings, "review_answers_enabled", False)
    monkeypatch.setattr(settings, "hearing_adaptive_enabled", False)

    async def forbidden_transport(*args, **kwargs):
        raise AssertionError("Real HTTP transport is disabled in tests; use ASGITransport or MockTransport.")

    def forbidden_sync_transport(*args, **kwargs):
        raise AssertionError("Real HTTP transport is disabled in tests; use MockTransport.")

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", forbidden_transport)
    monkeypatch.setattr(httpx.HTTPTransport, "handle_request", forbidden_sync_transport)

    async def forbidden_ai(*args, **kwargs):
        raise AssertionError("External AI calls are disabled in tests; provide a controlled response.")

    async def forbidden_stream(*args, **kwargs):
        raise AssertionError("External AI streams are disabled in tests; provide a controlled response.")
        yield ""  # Preserve the provider's async-iterator contract.

    def forbidden_mail(*args, **kwargs):
        raise AssertionError("Email sending is disabled in tests; capture messages explicitly.")

    monkeypatch.setattr(LiteLLMProvider, "complete", forbidden_ai)
    monkeypatch.setattr(LiteLLMProvider, "complete_grounded", forbidden_ai)
    monkeypatch.setattr(LiteLLMProvider, "stream", forbidden_stream)
    monkeypatch.setattr(email_approval, "send_mail", forbidden_mail)
