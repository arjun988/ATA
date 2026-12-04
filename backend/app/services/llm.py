from __future__ import annotations

import json
import re
from typing import Any, AsyncIterator, Optional

from app.core.config import get_settings
from app.core.logging import get_logger

logger = get_logger("llm")

LANG_NAMES = {
    "en": "English",
    "hi": "Hindi (Devanagari)",
    "mr": "Marathi (Devanagari)",
    "bn": "Bengali",
    "ta": "Tamil",
    "te": "Telugu",
    "kn": "Kannada",
    "ml": "Malayalam",
    "gu": "Gujarati",
    "pa": "Punjabi",
    "or": "Odia",
    "as": "Assamese",
    "ur": "Urdu",
}


def lang_label(code: str) -> str:
    return LANG_NAMES.get((code or "en")[:2], code or "English")


def _message_text(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for part in content:
            if isinstance(part, dict) and part.get("type") == "text":
                parts.append(str(part.get("text") or ""))
            elif isinstance(part, str):
                parts.append(part)
        return "\n".join(parts)
    return str(content or "")


class StubLLMProvider:
    """Deterministic provider used when no API keys are configured."""

    async def complete(self, messages: list[dict[str, Any]], **kwargs: Any) -> str:
        mode = kwargs.get("mode", "citizen")
        if mode == "clarify":
            return self._clarify(kwargs.get("structured_context") or {})
        if mode == "translate":
            return _message_text(next((m["content"] for m in reversed(messages) if m["role"] == "user"), ""))
        if mode == "student":
            user_text = _message_text(next((m["content"] for m in reversed(messages) if m["role"] == "user"), ""))
            return self._student(user_text)
        if mode == "professional":
            user_text = _message_text(next((m["content"] for m in reversed(messages) if m["role"] == "user"), ""))
            return self._professional(user_text)
        return self._citizen(kwargs.get("structured_context") or {})

    async def complete_grounded(
        self, messages: list[dict[str, Any]], **kwargs: Any
    ) -> tuple[str, list[dict[str, Any]]]:
        text = await self.complete(messages, **kwargs)
        ctx = kwargs.get("structured_context") or {}
        return text, list(ctx.get("sources") or [])

    async def stream(self, messages: list[dict[str, Any]], **kwargs: Any) -> AsyncIterator[str]:
        text = await self.complete(messages, **kwargs)
        step = max(20, len(text) // 12)
        for i in range(0, len(text), step):
            yield text[i : i + step]

    def _clarify(self, ctx: dict) -> str:
        from app.agents.citizen_graph import clarification_question

        field = (ctx.get("missing_fields") or ["state"])[0]
        return clarification_question(
            field,
            ctx.get("language") or "en",
            attempt=int(ctx.get("attempt") or 1),
            facts=ctx.get("facts") or {},
        )

    def _citizen(self, ctx: dict) -> str:
        clarification = ctx.get("clarification")
        if clarification:
            return clarification
        jurisdiction = ctx.get("jurisdiction") or "India (jurisdiction to be confirmed)"
        sources = ctx.get("sources") or []
        source_lines = (
            "\n".join(f"- [{s['title']}]({s['source_url']})" for s in sources)
            if sources
            else "- No matching authoritative sources were retrieved for this query yet."
        )
        lang = str(ctx.get("language") or "en")[:2]
        if lang == "hi":
            return (
                f"**क्षेत्राधिकार:** {jurisdiction}\n\n"
                f"**संसाधन:**\n{source_lines}\n\n"
                "लिखित में बकाया मांगें, राज्य श्रम कार्यालय / श्रम सुविधा जाँचें।\n\n"
                "**Disclaimer:** A.T.A. सामान्य कानूनी जानकारी देता है।"
            )
        if lang == "mr":
            return (
                f"**अधिकारक्षेत्र:** {jurisdiction}\n\n"
                f"**संसाधने:**\n{source_lines}\n\n"
                "लेखी स्वरूपात थकबाकी मागा, राज्य श्रम कार्यालय तपासा.\n\n"
                "**Disclaimer:** A.T.A. सामान्य कायदेशीर माहिती देते."
            )
        return (
            "**In short:** You can demand your unpaid dues in writing and escalate to the labour authorities.\n\n"
            "**The law:**\n"
            "- Article 21 and Article 23, Constitution of India — right to livelihood; no forced or unpaid labour.\n"
            "- Section 17, Code on Wages, 2019 — wages must be paid within the prescribed time.\n\n"
            "**Do this now:**\n"
            "1. Send a written demand for dues to your employer and keep a copy.\n"
            "2. File a complaint with your state labour office or on Shram Suvidha.\n\n"
            "===DETAILS===\n\n"
            f"### Jurisdiction\n{jurisdiction}\n\n"
            f"### Resources\n{source_lines}\n\n"
            "### Next steps\nConsult a labour lawyer or your District Legal Services Authority for free legal aid.\n\n"
            "**Disclaimer:** A.T.A. provides general legal information, not professional counsel."
        )

    def _student(self, user_text: str) -> str:
        return (
            f"**Learning note on:** {user_text[:200]}\n\n"
            "Indian law spans the Constitution, statutes, rules, and case law. "
            "Always verify primary sources.\n\n"
            "**Disclaimer:** Educational information only."
        )

    def _professional(self, user_text: str) -> str:
        if "Return ONLY valid JSON" in user_text or "Document text:" in user_text or "uploaded image" in user_text.lower():
            return (
                '{"summary":"Stub analysis of the uploaded case material. Configure an LLM key for live OCR and citations.",'
                '"document_type":"evidence",'
                '"key_facts":["Uploaded file received for case research"],'
                '"provisions":[{"ref":"S. 173(4), BNSS 2023 (old S. 154(3) CrPC)","why":"Escalate if police refuse FIR","confidence":"low"}],'
                '"articles":[{"ref":"Art. 21, Constitution of India","why":"Fair procedure and access to justice","confidence":"medium"}],'
                '"next_steps":["Verify facts against the original file","Discuss next steps in Talk with this case selected"],'
                '"risks":["Stub provider — citations must be verified"],'
                '"extracted_text":' + json.dumps(user_text[:1500]) + "}"
            )
        return (
            f"**Research brief:** {user_text[:200]}\n\n"
            "Verify statutes on India Code and judgments on SCI / High Court portals.\n\n"
            "**Disclaimer:** Not legal advice."
        )


class LiteLLMProvider:
    def __init__(self) -> None:
        self.settings = get_settings()
        self._ensure_provider_env()

    def _ensure_provider_env(self) -> None:
        import os

        if self.settings.openai_api_key:
            os.environ.setdefault("OPENAI_API_KEY", self.settings.openai_api_key)
        if self.settings.anthropic_api_key:
            os.environ.setdefault("ANTHROPIC_API_KEY", self.settings.anthropic_api_key)
        gemini = self.settings.resolved_gemini_key
        if gemini:
            os.environ["GEMINI_API_KEY"] = gemini
            os.environ["GOOGLE_API_KEY"] = gemini

    def _model(self) -> str:
        model = (self.settings.litellm_model or "").strip()
        if self.settings.resolved_gemini_key and (
            not model or model.startswith("gpt-") or model == "gpt-4o-mini"
        ):
            return "gemini/gemini-flash-latest"
        return model or "gemini/gemini-flash-latest"

    def _model_chain(self, primary: str) -> list[str]:
        if not primary.startswith("gemini/"):
            return [primary]
        chain = [primary, "gemini/gemini-2.5-flash", "gemini/gemini-flash-lite-latest", "gemini/gemini-3.5-flash-lite"]
        return list(dict.fromkeys(chain))

    def _uses_gemini(self) -> bool:
        return self._model().startswith("gemini/") or bool(self.settings.resolved_gemini_key)

    async def complete(self, messages: list[dict[str, str]], **kwargs: Any) -> str:
        text, _ = await self.complete_grounded(messages, **kwargs)
        return text

    async def complete_grounded(
        self, messages: list[dict[str, str]], **kwargs: Any
    ) -> tuple[str, list[dict[str, Any]]]:
        from litellm import acompletion

        model = self._model()
        web_search = bool(kwargs.get("web_search", False)) and self.settings.llm_web_search
        # Privilege / no-training: default deny. Only allow provider logging when user opted in.
        allow_train = bool(kwargs.get("training_consent", False))
        call_kwargs: dict[str, Any] = {
            "model": model,
            "messages": messages,
            "temperature": kwargs.get("temperature", 0.2),
        }
        if not allow_train:
            # Best-effort provider hints — never send client data to training sinks from our side.
            call_kwargs["metadata"] = {
                "ata_no_train": True,
                "ata_privilege": True,
                "ata_data_region": get_settings().data_residency_region or "IN",
            }
            logger.info("llm_no_train", model=model, training_consent=False)
        if web_search and self._uses_gemini():
            # Gemini Google Search grounding (live web)
            call_kwargs["tools"] = [{"googleSearch": {}}]
            logger.info("llm_complete_grounded", model=model, web_search=True)
        else:
            logger.info("llm_complete", model=model, web_search=False)

        resp = None
        last_error: Exception | None = None
        for candidate in self._model_chain(model):
            call_kwargs["model"] = candidate
            while True:
                try:
                    resp = await acompletion(**call_kwargs, timeout=45, num_retries=0)
                    break
                except Exception as e:
                    last_error = e
                    if "tools" in call_kwargs:
                        # Search grounding has its own (smaller) quota; keep the model, drop search
                        logger.warning("web_search_failed_retrying", model=candidate, error=type(e).__name__ if kwargs.get("redact_errors") else str(e)[:200])
                        call_kwargs.pop("tools", None)
                        continue
                    if _is_capacity_error(e) or "timeout" in str(e).lower():
                        logger.warning("llm_capacity_fallback", model=candidate, error=type(e).__name__ if kwargs.get("redact_errors") else str(e)[:160])
                        break
                    raise
            if resp is not None:
                break
        if resp is None:
            raise last_error or RuntimeError("LLM unavailable")

        content = (resp.choices[0].message.content or "").strip()
        sources = _extract_grounding_sources(resp)
        # Also pull markdown links from the answer itself
        sources = _merge_sources(sources, _links_from_markdown(content))
        return content, sources

    async def stream(self, messages: list[dict[str, str]], **kwargs: Any) -> AsyncIterator[str]:
        from litellm import acompletion

        model = self._model()
        resp = await acompletion(model=model, messages=messages, stream=True, temperature=0.2)
        async for chunk in resp:
            delta = chunk.choices[0].delta.content
            if delta:
                yield delta


def _is_capacity_error(exc: Exception) -> bool:
    text = f"{type(exc).__name__} {exc}".lower()
    return any(
        k in text
        for k in ("503", "429", "unavailable", "overloaded", "high demand", "rate limit", "ratelimit", "resource_exhausted")
    )


def _extract_grounding_sources(resp: Any) -> list[dict[str, Any]]:
    """Pull citation URLs from Gemini grounding metadata when present."""
    sources: list[dict[str, Any]] = []
    try:
        hidden = getattr(resp, "_hidden_params", None) or {}
        meta_lists = []
        for key in (
            "vertex_ai_grounding_metadata",
            "gemini_grounding_metadata",
            "grounding_metadata",
        ):
            if hidden.get(key):
                meta_lists.append(hidden[key])
        # Newer litellm may attach on model_extra / provider fields
        raw = getattr(resp, "model_extra", None) or {}
        if isinstance(raw, dict):
            for key in ("grounding_metadata", "search_results"):
                if raw.get(key):
                    meta_lists.append(raw[key])

        for meta in meta_lists:
            items = meta if isinstance(meta, list) else [meta]
            for item in items:
                if not isinstance(item, dict):
                    continue
                chunks = item.get("groundingChunks") or item.get("grounding_chunks") or []
                for ch in chunks:
                    web = (ch or {}).get("web") or {}
                    uri = web.get("uri") or web.get("url")
                    title = web.get("title") or uri
                    if uri:
                        sources.append(
                            {
                                "title": title,
                                "source_url": uri,
                                "snippet": "",
                                "authority_level": "web",
                            }
                        )
                supports = item.get("groundingSupports") or []
                for sup in supports:
                    # ignore; chunks already covered
                    _ = sup
    except Exception as e:
        logger.warning("grounding_parse_failed", error=str(e)[:160])
    return sources


def _links_from_markdown(text: str) -> list[dict[str, Any]]:
    found: list[dict[str, Any]] = []
    for title, url in re.findall(r"\[([^\]]+)\]\((https?://[^)]+)\)", text or ""):
        found.append(
            {
                "title": title.strip() or url,
                "source_url": url.strip(),
                "snippet": "",
                "authority_level": "web",
            }
        )
    for url in re.findall(r"(?<!\()(https?://[^\s)\]>]+)", text or ""):
        if not any(s["source_url"] == url for s in found):
            found.append(
                {
                    "title": url,
                    "source_url": url,
                    "snippet": "",
                    "authority_level": "web",
                }
            )
    return found


def _merge_sources(
    primary: list[dict[str, Any]], secondary: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    seen: set[str] = set()
    out: list[dict[str, Any]] = []
    for s in primary + secondary:
        url = (s.get("source_url") or "").strip()
        if not url or url in seen:
            continue
        seen.add(url)
        out.append(s)
    return out[:8]


def get_llm():
    settings = get_settings()
    if settings.has_llm_provider:
        logger.info("llm_provider", provider="litellm", model=settings.litellm_model)
        return LiteLLMProvider()
    logger.info("llm_provider", provider="stub")
    return StubLLMProvider()


def parse_json_loose(text: str) -> dict[str, Any]:
    text = text.strip()
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        start = text.find("{")
        end = text.rfind("}")
        if start >= 0 and end > start:
            try:
                return json.loads(text[start : end + 1])
            except json.JSONDecodeError:
                return {}
        return {}
