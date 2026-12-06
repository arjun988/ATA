"""Bounded retrieval over permitted current publications, with revalidation at return."""
import re
import unicodedata
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import and_, func, select

from app.core.config import get_settings
from app.legal.embeddings import PROFILE_ID, EmbeddingUnavailable, configuration_status, embed_text_async, normalize_vector
from app.legal.keywords import terms
from app.models.user import User
from app.models.vault import VaultCollection, VaultDocument, VaultSearchIndex, VaultVersion
from app.services import vault as v

CHUNK_PROFILE = "vault:codepoints1200:overlap160:title:v1"
MAX_DOCUMENTS = 200
MAX_PAYLOAD_CHARS = 8_000_000
MAX_INDEX_CHARS = 8_000_000
MAX_INDEX_CHUNKS = 64


def chunks(text: str):
    start = 0
    while start < len(text):
        end = min(start + 1200, len(text))
        yield {"start": start, "end": end, "text": text[start:end]}
        if end == len(text):
            break
        start = end - 160


def embedding_input(snapshot: dict, chunk: dict) -> str:
    return f"Title: {snapshot['title']}\n\n{chunk['text']}"


def search_terms(text: str) -> set[str]:
    # Keep single-digit references too; shared lexical tokenizer handles Indic marks.
    normalized = unicodedata.normalize("NFKC", text).casefold()
    return terms(text) | set(re.findall(r"\b\d+\b", normalized))


def current_scope(actor: User, collection_id: UUID | None = None):
    predicate = and_(v.accessible(actor), VaultCollection.archived_at.is_(None),
        VaultDocument.organization_id == actor.organization_id,
        VaultVersion.organization_id == actor.organization_id,
        VaultDocument.status == "published", VaultVersion.number == VaultDocument.current_version)
    if collection_id is not None:
        predicate = and_(predicate, VaultCollection.id == collection_id)
    return predicate


def joined(stmt):
    return stmt.select_from(VaultVersion).join(VaultDocument, and_(
        VaultDocument.id == VaultVersion.document_id,
        VaultDocument.collection_id == VaultVersion.collection_id,
        VaultDocument.organization_id == VaultVersion.organization_id)).join(VaultCollection, and_(
        VaultCollection.id == VaultDocument.collection_id,
        VaultCollection.organization_id == VaultDocument.organization_id))


async def candidates(db, actor, collection_id):
    predicate = current_scope(actor, collection_id)
    total = await db.scalar(joined(select(func.count())).where(predicate))
    rows = (await db.execute(joined(select(
        VaultVersion.id, VaultVersion.number, VaultVersion.document_id, VaultVersion.collection_id,
        VaultDocument.version.label("document_revision"), VaultCollection.version.label("collection_revision"),
        func.length(VaultVersion.payload).label("payload_size")))
        .where(predicate).order_by(VaultVersion.created_at.desc(), VaultVersion.id).limit(MAX_DOCUMENTS))).mappings().all()
    return int(total), [dict(row) for row in rows]


def semantic_status() -> str:
    if not get_settings().vault_semantic_search_enabled:
        return "disabled"
    return configuration_status()


def compatible_index(index: VaultSearchIndex, snapshot: dict) -> list[dict] | None:
    if (index.embedding_profile != PROFILE_ID or index.chunk_profile != CHUNK_PROFILE
            or index.source_digest != v.fingerprint(snapshot)):
        return None
    try:
        saved = v.decode(index.payload)["chunks"]
        expected = list(chunks(snapshot["extracted_text"]))
        if not 0 < len(saved) == len(expected) <= MAX_INDEX_CHUNKS:
            return None
        output = []
        for item, actual in zip(saved, expected):
            if item["start"] != actual["start"] or item["end"] != actual["end"]:
                return None
            output.append({**actual, "vector": normalize_vector(item["vector"])})
        return output
    except Exception:
        return None


async def search(db, actor: User, body):
    query_terms = search_terms(body.query)
    if not query_terms:
        raise HTTPException(422, "Use at least one specific word or number to search")
    if body.collection_id:
        await v.collection(db, actor, body.collection_id)
    total, before = await candidates(db, actor, body.collection_id)
    selected, used = [], 0
    for item in before:
        if used + item["payload_size"] > MAX_PAYLOAD_CHARS:
            continue
        selected.append(item["id"])
        used += item["payload_size"]
    # All text/vector payload queries repeat the authorization predicate. Nothing
    # outside this filtered set is decrypted, ranked, counted, or sent to a provider.
    rows = (await db.execute(joined(select(VaultVersion, VaultCollection.payload))
        .where(current_scope(actor, body.collection_id), VaultVersion.id.in_(selected)))).all() if selected else []
    snapshots, names = {}, {}
    for version, collection_payload in rows:
        try:
            snapshot = v.decode(version.payload)
            if not all(isinstance(snapshot.get(key), str) for key in ("extracted_text", "title", "filename")):
                continue
            snapshots[version.id] = (version, snapshot)
            names[version.collection_id] = v.decode(collection_payload)["name"]
        except Exception:
            # No fallback to original matter data or AI summaries on decryption failure.
            snapshots.pop(version.id, None)
    vectors = {}
    semantic_reason = "not_requested" if body.mode == "keyword" else semantic_status()
    if body.mode == "hybrid" and semantic_reason == "configured_not_probed" and snapshots:
        index_meta = (await db.execute(joined(select(VaultSearchIndex.version_id,
            func.length(VaultSearchIndex.payload)))
            .join(VaultSearchIndex, VaultSearchIndex.version_id == VaultVersion.id)
            .where(current_scope(actor, body.collection_id), VaultVersion.id.in_(snapshots),
                VaultSearchIndex.embedding_profile == PROFILE_ID, VaultSearchIndex.chunk_profile == CHUNK_PROFILE)
            .order_by(VaultVersion.id))).all()
        chosen, used_index = [], 0
        for version_id, size in index_meta:
            if used_index + size <= MAX_INDEX_CHARS:
                chosen.append(version_id)
                used_index += size
        indexes = (await db.scalars(joined(select(VaultSearchIndex))
            .join(VaultSearchIndex, VaultSearchIndex.version_id == VaultVersion.id)
            .where(current_scope(actor, body.collection_id), VaultVersion.id.in_(chosen)))).all() if chosen else []
        for index in indexes:
            try:
                compatible = compatible_index(index, snapshots[index.version_id][1])
                if compatible:
                    vectors[index.version_id] = compatible
            except Exception:
                continue  # Malformed/encrypted indexes cannot become pseudo-vectors.
        semantic_reason = "no_compatible_index" if not vectors else "ready"
    elif body.mode == "hybrid" and semantic_reason == "configured_not_probed":
        semantic_reason = "no_compatible_index"
    query_vector = None
    if vectors:
        try:
            query_vector = await embed_text_async(body.query, task="RETRIEVAL_QUERY")
        except EmbeddingUnavailable as exc:
            semantic_reason = exc.code
    hits = []
    for version, snapshot in snapshots.values():
        title_score = len(query_terms & search_terms(snapshot["title"])) / len(query_terms)
        ranked = []
        for chunk in (vectors.get(version.id) if query_vector is not None and version.id in vectors else chunks(snapshot["extracted_text"])):
            text_score = len(query_terms & search_terms(chunk["text"])) / len(query_terms)
            lexical = .85 * text_score + .15 * title_score
            similarity = sum(a * b for a, b in zip(query_vector, chunk["vector"])) if query_vector is not None and "vector" in chunk else 0
            semantic = similarity if similarity >= .45 else 0
            if lexical <= 0 and semantic <= 0:
                continue
            score = lexical + .4 * semantic
            ranked.append({"version_id": str(version.id), "document_id": str(version.document_id),
                "collection_id": str(version.collection_id), "collection_name": names[version.collection_id],
                "title": snapshot["title"], "filename": snapshot["filename"], "number": version.number,
                "start": chunk["start"], "end": chunk["end"], "excerpt": chunk["text"],
                "reference": f"Published v{version.number}, text characters {chunk['start'] + 1}–{chunk['end']}",
                "match": "hybrid" if lexical and semantic else "keyword" if lexical else "semantic",
                "score": round(score, 6)})
        ranked.sort(key=lambda item: (-item["score"], item["start"]))
        # Two non-overlapping excerpts per document avoid repeated boundary matches.
        kept = []
        for hit in ranked:
            if not any(hit["start"] < prior["end"] and hit["end"] > prior["start"] for prior in kept):
                kept.append(hit)
            if len(kept) == 2:
                break
        hits.extend(kept)
    hits.sort(key=lambda item: (-item["score"], item["version_id"], item["start"]))
    # Network/CPU work ran outside the organization lock. Serialize the final
    # permission/publication check with revocation, suspension, and withdrawal.
    await v.lock_actor(db, actor)
    final_total, after = await candidates(db, actor, body.collection_id)
    if total != final_total or before != after:
        raise HTTPException(409, "Access or publications changed during search. Search again.")
    return {"items": hits[:body.limit], "mode": "hybrid" if query_vector is not None else "keyword",
        "semantic_status": semantic_reason, "eligible_documents": total, "searched_documents": len(snapshots),
        "semantic_documents": len(vectors) if query_vector is not None else 0,
        "partial": len(snapshots) < total, "more_matches": len(hits) > body.limit,
        "reference_basis": "published_text_characters", "max_documents": MAX_DOCUMENTS}


async def source(db, actor: User, version_id: UUID, start: int, end: int):
    if end <= start or end - start > 2000:
        raise HTTPException(422, "Invalid source range")
    await v.lock_actor(db, actor)
    row = (await db.execute(joined(select(VaultVersion, VaultCollection.payload))
        .where(current_scope(actor), VaultVersion.id == version_id))).first()
    if row is None:
        v.not_found()
    version, collection_payload = row
    snapshot = v.decode(version.payload)
    text = snapshot["extracted_text"]
    if end > len(text):
        raise HTTPException(422, "Invalid source range")
    return {"version_id": version.id, "document_id": version.document_id, "collection_id": version.collection_id,
        "collection_name": v.decode(collection_payload)["name"], "number": version.number,
        "title": snapshot["title"], "filename": snapshot["filename"], "start": start, "end": end,
        "excerpt": text[start:end], "before": text[max(0, start - 400):start], "after": text[end:end + 400],
        "reference": f"Published v{version.number}, text characters {start + 1}–{end}"}
