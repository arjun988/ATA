"""Permission-filtered keyword retrieval until durable matter indexes are built."""

from __future__ import annotations

import re
from typing import Any
from uuid import UUID

from sqlalchemy import select

from app.legal.keywords import keyword_score
from app.models.research import UploadedDocument
from app.services.case_access import AccessGrant, filter_documents_async
from app.services.crypto_at_rest import plain_document_text


def _chunk_text(text: str, size: int = 900, overlap: int = 120) -> list[str]:
    text = re.sub(r"\s+", " ", text or "").strip()
    if not text:
        return []
    chunks: list[str] = []
    i = 0
    while i < len(text) and len(chunks) < 80:
        chunks.append(text[i : i + size])
        i += max(1, size - overlap)
    return chunks


async def retrieve_matter_chunks(
    db,
    *,
    case_id: UUID,
    question: str,
    grant: AccessGrant | None = None,
    owner_user_id: UUID | None = None,
    top_k: int = 8,
) -> list[dict[str, Any]]:
    # All callers must first obtain a grant from require_case_access/get_access_grant.
    if grant is None or top_k <= 0:
        return []
    q = select(UploadedDocument).where(UploadedDocument.case_id == case_id)
    docs = (await db.execute(q.order_by(UploadedDocument.created_at.desc()))).scalars().all()
    docs = await filter_documents_async(db, case_id, list(docs), grant)
    scored: list[dict[str, Any]] = []
    for d in docs:
        plain = plain_document_text(d)
        for idx, chunk in enumerate(_chunk_text(plain)):
            score = keyword_score(question, chunk)
            if score <= 0:
                continue
            scored.append(
                {
                    "document_id": str(d.id),
                    "filename": d.filename,
                    "chunk_index": idx,
                    "text": chunk,
                    "score": round(score, 4),
                    "retrieval_mode": "keyword",
                    "document_version": d.version,
                }
            )
    scored.sort(key=lambda x: (-x["score"], x["document_id"], x["chunk_index"]))
    return scored[:top_k]


def format_rag_block(chunks: list[dict[str, Any]]) -> str:
    lines = ["Keyword-matched excerpts, not semantic search. Chunk numbers are not page citations."] if chunks else []
    for i, c in enumerate(chunks, 1):
        lines.append(f"[{i}] {c['filename']} (chunk {c['chunk_index']}, score={c['score']})\n{c['text']}")
    return "\n\n".join(lines)
