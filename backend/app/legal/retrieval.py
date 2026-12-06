from __future__ import annotations

import logging
from typing import Any, Optional

from sqlalchemy import func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.legal.embeddings import (
    EMBED_DIM, EMBED_MODEL, PROFILE_ID, EmbeddingUnavailable,
    compatible_vector, configuration_status, embed_text_async,
)
from app.legal.keywords import keyword_score, terms
from app.models.legal import LegalChunk, LegalDocument
from app.schemas.legal import LegalDocumentOut, LegalSearchHit, LegalSearchRequest, LegalSearchResponse

logger = logging.getLogger(__name__)


def _scope(body: LegalSearchRequest):
    stmt = select(LegalChunk, LegalDocument).join(LegalDocument, LegalChunk.document_id == LegalDocument.id)
    if body.jurisdiction and body.jurisdiction.lower() not in {"india", "bharat"}:
        stmt = stmt.where(or_(LegalDocument.jurisdiction.ilike(f"%{body.jurisdiction}%"),
                             LegalDocument.jurisdiction.ilike("%India%")))
    elif body.jurisdiction:
        stmt = stmt.where(LegalDocument.jurisdiction.ilike("%India%"))
    if body.document_type:
        stmt = stmt.where(LegalDocument.document_type == body.document_type)
    if body.court:
        stmt = stmt.where(LegalDocument.source_authority.ilike(f"%{body.court}%"))
    return stmt


def _profile_scope(stmt):
    return stmt.where(LegalChunk.embedding.is_not(None),
                      LegalChunk.meta["embedding_profile"].astext == PROFILE_ID,
                      LegalChunk.meta["embedding_task"].astext == "RETRIEVAL_DOCUMENT")


async def index_status(db: AsyncSession) -> dict:
    total = await db.scalar(select(func.count()).select_from(LegalChunk))
    vectors = await db.scalar(select(func.count()).select_from(LegalChunk).where(LegalChunk.embedding.is_not(None)))
    tagged = await db.scalar(_profile_scope(select(func.count()).select_from(LegalChunk)))
    return {"configuration": configuration_status(), "provider_probed": False,
            "profile": PROFILE_ID, "model": EMBED_MODEL, "dimensions": EMBED_DIM,
            "total_chunks": total, "stored_vectors": vectors, "current_profile_tagged": tagged,
            "legacy_or_other_vectors": vectors - tagged,
            "matter_retrieval_mode": "keyword",
            "note": "Tags alone do not prove readiness. Search also validates content hashes and vectors. Run the read-only reindex plan for a full check."}


async def hybrid_search(db: AsyncSession, body: LegalSearchRequest) -> LegalSearchResponse:
    stmt = _scope(body)
    state = configuration_status()
    q_emb = None
    vector_rows = []
    if state == "configured_not_probed":
        tagged = (await db.execute(_profile_scope(stmt).limit(1))).first()
        if not tagged:
            state = "index_unavailable"
        else:
            try:
                q_emb = await embed_text_async(body.query, task="RETRIEVAL_QUERY")
                # A failed vector query must not poison the caller's transaction.
                async with db.begin_nested():
                    vector_rows = (await db.execute(
                        _profile_scope(stmt).order_by(LegalChunk.embedding.cosine_distance(q_emb), LegalChunk.id)
                        .limit(max(body.limit * 8, 40)))).all()
                state = "ready"
            except EmbeddingUnavailable as exc:
                state = exc.code
                logger.warning("legal_retrieval_keyword_fallback: %s", state)
            except SQLAlchemyError:
                state = "vector_query_failed"
                logger.warning("legal_retrieval_keyword_fallback: vector_query_failed")
                q_emb = None

    query_terms = sorted(terms(body.query))[:16]
    if query_terms:
        clause = or_(*[column.ilike(f"%{term}%") for term in query_terms
                       for column in (LegalChunk.content, LegalChunk.provision_ref, LegalDocument.title)])
        keyword_rows = (await db.execute(stmt.where(clause).order_by(LegalChunk.id).limit(120))).all()
    else:
        keyword_rows = []

    scored = {}
    semantic_used = False
    for chunk, doc in [*vector_rows, *keyword_rows]:
        kw = keyword_score(body.query, f"{doc.title} {chunk.content} {chunk.provision_ref or ''}")
        vector = compatible_vector(chunk) if q_emb is not None else None
        sem = 0.0
        if vector is not None:
            semantic_used = True
            sem = max(0.0, sum(a * b for a, b in zip(q_emb, vector)))
        # No random-vector matches and no unconditional rank-position bonus.
        if kw > 0 or sem > 0.12:
            scored[str(chunk.id)] = (0.55 * kw + 0.45 * sem, chunk, doc)
    if state == "ready" and not semantic_used:
        state = "index_unavailable"
    mode = "hybrid" if semantic_used else "keyword"
    ranked = sorted(scored.values(), key=lambda row: (-row[0], str(row[1].id)))[:body.limit]
    hits = [LegalSearchHit(document=LegalDocumentOut.model_validate(doc), chunk_id=chunk.id,
                provision_ref=chunk.provision_ref, snippet=chunk.content[:400], score=round(score, 4))
            for score, chunk, doc in ranked]
    notes = []
    if mode == "keyword":
        notes.append(f"Keyword-only retrieval (semantic status: {state}). Semantic relevance has not been assessed.")
    else:
        notes.append("Semantic ranking uses only compatible, versioned vectors; other chunks use keyword matching.")
    if not hits:
        notes.append("No matching snippets were found in the searched corpus. Do not invent citations.")
    return LegalSearchResponse(query=body.query, hits=hits, uncertainty=" ".join(notes),
                               retrieval_mode=mode, embedding_status=state,
                               embedding_profile=PROFILE_ID if semantic_used else None)


async def search_chunks_for_query(
    db: AsyncSession, query: str, *, jurisdiction: Optional[str] = None, limit: int = 5,
) -> list[dict[str, Any]]:
    response = await hybrid_search(db, LegalSearchRequest(query=query, jurisdiction=jurisdiction, limit=limit))
    return [{"title": hit.document.title, "source_url": hit.document.source_url,
             "source_authority": hit.document.source_authority, "jurisdiction": hit.document.jurisdiction,
             "provision_ref": hit.provision_ref, "snippet": hit.snippet, "score": hit.score,
             "document_id": str(hit.document.id), "chunk_id": str(hit.chunk_id),
             "retrieval_mode": response.retrieval_mode, "retrieval_note": response.uncertainty}
            for hit in response.hits]
