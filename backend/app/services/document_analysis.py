from __future__ import annotations

import base64
import json
import re
from io import BytesIO
from typing import Any

from app.core.logging import get_logger
from app.services.llm import get_llm

logger = get_logger("document_analysis")

PDF_TYPES = {"application/pdf", "application/x-pdf"}
IMAGE_TYPES = {
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "image/gif",
    "image/bmp",
    "image/tiff",
    "image/tif",
    "image/heic",
    "image/heif",
    "image/x-icon",
    "image/vnd.microsoft.icon",
}
IMAGE_EXTENSIONS = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".bmp": "image/bmp",
    ".tif": "image/tiff",
    ".tiff": "image/tiff",
    ".heic": "image/heic",
    ".heif": "image/heif",
    ".ico": "image/x-icon",
}

ANALYSIS_PROMPT = (
    "You are A.T.A., an Indian legal research assistant. Analyse the uploaded case material.\n"
    "Return ONLY valid JSON with this shape:\n"
    "{\n"
    '  "summary": "2-4 sentence plain-language summary",\n'
    '  "document_type": "fir|charge_sheet|order|notice|evidence|medical|contract|other",\n'
    '  "key_facts": ["fact1", "fact2"],\n'
    '  "provisions": [\n'
    '    {"ref": "S. 173(4), BNSS 2023 (old S. 154(3) CrPC)", "why": "why it helps", "confidence": "high|medium|low"},\n'
    "  ],\n"
    '  "articles": [\n'
    '    {"ref": "Art. 21, Constitution of India", "why": "why relevant", "confidence": "high|medium|low"}\n'
    "  ],\n"
    '  "next_steps": ["concrete action 1", "concrete action 2"],\n'
    '  "risks": ["risk or gap"],\n'
    '  "extracted_text": "full readable text transcribed from the document/image",\n'
    '  "extracted_fields": {\n'
    '    "parties": "comma-separated party names",\n'
    '    "effective_date": "YYYY-MM-DD or date as written",\n'
    '    "amounts": "money amounts if any",\n'
    '    "clauses": "key operative clauses short",\n'
    '    "jurisdiction_place": "place/police station/court if stated"\n'
    "  }\n"
    "}\n"
    "Rules:\n"
    "- Prefer new criminal codes (BNS/BNSS/BSA 2023) with old CrPC/IPC in brackets when relevant.\n"
    "- Never invent section numbers. If unsure, omit or mark confidence low.\n"
    "- If the file is an image of a document, OCR/transcribe into extracted_text.\n"
    "- provisions and articles must be useful for fighting or defending the matter.\n"
    "- Fill extracted_fields from the document; use empty string when unknown.\n"
)


def normalize_content_type(filename: str | None, content_type: str | None) -> str:
    ct = (content_type or "").split(";")[0].strip().lower()
    if ct in PDF_TYPES or ct in IMAGE_TYPES:
        return "image/jpeg" if ct == "image/jpg" else ("image/tiff" if ct == "image/tif" else ct)
    name = (filename or "").lower()
    for ext, mapped in IMAGE_EXTENSIONS.items():
        if name.endswith(ext):
            return mapped
    if name.endswith(".pdf"):
        return "application/pdf"
    return ct or "application/octet-stream"


def is_supported_upload(content_type: str) -> bool:
    return content_type in PDF_TYPES or content_type in IMAGE_TYPES


def extract_pdf_text(data: bytes) -> str:
    try:
        from pypdf import PdfReader
    except ImportError:
        return ""
    reader = PdfReader(BytesIO(data))
    parts: list[str] = []
    for page in reader.pages[:50]:
        try:
            parts.append(page.extract_text() or "")
        except Exception:
            continue
    return "\n".join(parts).strip()


def _parse_analysis_json(raw: str) -> dict[str, Any]:
    text = (raw or "").strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    try:
        data = json.loads(text)
        if isinstance(data, dict):
            return data
    except json.JSONDecodeError:
        match = re.search(r"\{[\s\S]*\}", text)
        if match:
            try:
                data = json.loads(match.group(0))
                if isinstance(data, dict):
                    return data
            except json.JSONDecodeError:
                pass
    return {
        "summary": text[:2000] or "Analysis unavailable.",
        "document_type": "other",
        "key_facts": [],
        "provisions": [],
        "articles": [],
        "next_steps": [],
        "risks": [],
        "extracted_text": "",
    }


def _normalize_analysis(data: dict[str, Any], fallback_text: str = "") -> dict[str, Any]:
    provisions = data.get("provisions") or []
    articles = data.get("articles") or []
    if not isinstance(provisions, list):
        provisions = []
    if not isinstance(articles, list):
        articles = []
    extracted = (data.get("extracted_text") or fallback_text or "").strip()
    return {
        "summary": str(data.get("summary") or "No summary generated.").strip(),
        "document_type": str(data.get("document_type") or "other"),
        "key_facts": [str(x) for x in (data.get("key_facts") or []) if x][:12],
        "provisions": [
            {
                "ref": str(p.get("ref") or p) if isinstance(p, dict) else str(p),
                "why": str(p.get("why") or "") if isinstance(p, dict) else "",
                "confidence": str(p.get("confidence") or "medium") if isinstance(p, dict) else "medium",
            }
            for p in provisions
        ][:20],
        "articles": [
            {
                "ref": str(a.get("ref") or a) if isinstance(a, dict) else str(a),
                "why": str(a.get("why") or "") if isinstance(a, dict) else "",
                "confidence": str(a.get("confidence") or "medium") if isinstance(a, dict) else "medium",
            }
            for a in articles
        ][:12],
        "next_steps": [str(x) for x in (data.get("next_steps") or []) if x][:10],
        "risks": [str(x) for x in (data.get("risks") or []) if x][:8],
        "is_ai_analysis": True,
        "source_material_excerpt": extracted[:1000],
        "disclaimer": (
            "AI analysis is distinct from the uploaded source. Verify every section, article and citation "
            "against the original file and official portals before relying on it in court."
        ),
        "extracted_text": extracted[:50000],
    }


async def analyze_text_document(text: str, *, filename: str = "document") -> dict[str, Any]:
    if not (text or "").strip():
        return _normalize_analysis(
            {
                "summary": "No extractable text found in this file.",
                "document_type": "other",
                "key_facts": [],
                "provisions": [],
                "articles": [],
                "next_steps": ["Upload a clearer scan or typed PDF."],
                "risks": ["OCR / text extraction failed."],
                "extracted_text": "",
            }
        )
    excerpt = text[:12000]
    llm = get_llm()
    raw = await llm.complete(
        [
            {"role": "system", "content": ANALYSIS_PROMPT},
            {
                "role": "user",
                "content": f"Filename: {filename}\n\nDocument text:\n{excerpt}",
            },
        ],
        mode="professional",
        temperature=0.2,
    )
    parsed = _parse_analysis_json(raw)
    if not parsed.get("extracted_text"):
        parsed["extracted_text"] = text
    return _normalize_analysis(parsed, fallback_text=text)


async def analyze_image_bytes(data: bytes, *, content_type: str, filename: str = "image") -> dict[str, Any]:
    """Use vision LLM to OCR + analyse image evidence / scanned reports."""
    b64 = base64.b64encode(data).decode("ascii")
    mime = content_type if content_type in IMAGE_TYPES else "image/jpeg"
    if mime == "image/jpg":
        mime = "image/jpeg"
    llm = get_llm()
    messages = [
        {"role": "system", "content": ANALYSIS_PROMPT},
        {
            "role": "user",
            "content": [
                {
                    "type": "text",
                    "text": (
                        f"Filename: {filename}. This is an uploaded image of case material "
                        "(report, evidence, FIR, order, medical record, etc.). "
                        "Transcribe readable text and analyse for Indian law."
                    ),
                },
                {
                    "type": "image_url",
                    "image_url": {"url": f"data:{mime};base64,{b64}"},
                },
            ],
        },
    ]
    try:
        raw = await llm.complete(messages, mode="professional", temperature=0.2)
        parsed = _parse_analysis_json(raw)
        return _normalize_analysis(parsed)
    except Exception as exc:
        logger.warning("image_analysis_failed", error=str(exc)[:200])
        # Fallback: try text-only stub path if provider rejects multimodal
        return _normalize_analysis(
            {
                "summary": "Could not fully analyse this image with the vision model. Re-upload as PDF if possible.",
                "document_type": "evidence",
                "key_facts": [],
                "provisions": [],
                "articles": [],
                "next_steps": ["Retry upload or convert the image to a searchable PDF."],
                "risks": [f"Vision analysis failed: {str(exc)[:120]}"],
                "extracted_text": "",
            }
        )


async def analyze_upload(
    data: bytes,
    *,
    content_type: str,
    filename: str,
) -> tuple[str, dict[str, Any]]:
    """Return (extracted_text, analysis) for PDF, images, and Office/email formats."""
    from app.services.multi_format import extract_any, is_supported_multi

    if not is_supported_multi(content_type) and content_type not in PDF_TYPES | IMAGE_TYPES:
        raise ValueError(f"Unsupported content type: {content_type}")

    if content_type in IMAGE_TYPES:
        analysis = await analyze_image_bytes(data, content_type=content_type, filename=filename)
        extracted = str(analysis.get("extracted_text") or "").strip()
        return extracted[:50000], analysis

    text, meta = await extract_any(data, content_type=content_type, filename=filename)
    if meta.get("vision_analysis"):
        analysis = meta["vision_analysis"]
        extracted = str(analysis.get("extracted_text") or text or "").strip()
        return extracted[:50000], analysis

    analysis = await analyze_text_document(text, filename=filename)
    # Deterministically extracted source text must not be replaced by an LLM's
    # transcription/rephrasing (or the development stub's prompt echo).
    # AI interpretation stays in analysis; only images use model OCR above.
    return (text or "").strip()[:50000], analysis

# Back-compat aliases used by older research upload path
async def analyze_pdf_bytes(text: str) -> dict[str, Any]:
    return await analyze_text_document(text)
