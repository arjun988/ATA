"""Explicit single-version semantic indexing. Default is a read-only, provider-free plan."""
import argparse
import asyncio
import json
from uuid import UUID

from sqlalchemy import select

from app.core.config import get_settings
from app.database.session import AsyncSessionLocal
from app.legal.embeddings import PROFILE_ID, EmbeddingUnavailable, configuration_status, embed_text_async
from app.models.organization import Organization
from app.models.audit import AuditLog
from app.models.vault import VaultCollection, VaultDocument, VaultSearchIndex, VaultVersion
from app.services import vault as v
from app.services.vault_search import CHUNK_PROFILE, MAX_INDEX_CHUNKS, chunks, compatible_index, embedding_input, joined


async def target(db, organization_id, version_id):
    row = await db.scalar(joined(select(VaultVersion)).where(VaultVersion.id == version_id,
        VaultVersion.organization_id == organization_id, VaultDocument.organization_id == organization_id,
        VaultCollection.organization_id == organization_id, VaultCollection.archived_at.is_(None),
        VaultDocument.status == "published", VaultVersion.number == VaultDocument.current_version))
    if row is None:
        raise EmbeddingUnavailable("current_publication_not_found")
    return row


async def index_version(organization_id: UUID, version_id: UUID, *, apply=False, max_chunks=16):
    if not 1 <= max_chunks <= MAX_INDEX_CHUNKS:
        raise ValueError(f"max-chunks must be between 1 and {MAX_INDEX_CHUNKS}")
    async with AsyncSessionLocal() as db:
        row = await target(db, organization_id, version_id)
        snapshot = v.decode(row.payload)
        digest = v.fingerprint(snapshot)
        pieces = list(chunks(snapshot["extracted_text"]))
        old = await db.get(VaultSearchIndex, version_id)
        old_payload = old.payload if old else None
        compatible = compatible_index(old, snapshot) is not None if old else False
        result = {"mode": "apply" if apply else "plan", "organization_id": str(organization_id),
            "version_id": str(version_id), "profile": PROFILE_ID, "chunk_profile": CHUNK_PROFILE,
            "configuration": configuration_status(), "vault_semantic_enabled": get_settings().vault_semantic_search_enabled,
            "chunks": len(pieces), "max_chunks": max_chunks, "within_budget": 0 < len(pieces) <= max_chunks,
            "already_compatible": compatible, "updated": 0}
    if not apply or compatible:
        return result
    if not get_settings().vault_semantic_search_enabled:
        raise EmbeddingUnavailable("vault_semantic_disabled")
    if configuration_status() != "configured_not_probed":
        raise EmbeddingUnavailable(configuration_status())
    if not 0 < len(pieces) <= max_chunks:
        raise EmbeddingUnavailable("document_exceeds_chunk_budget")
    # No partial index is written. A later provider failure can still incur usage
    # for calls already completed; this command must never run at startup.
    generated = [{"start": piece["start"], "end": piece["end"],
        "vector": await embed_text_async(embedding_input(snapshot, piece), task="RETRIEVAL_DOCUMENT")}
        for piece in pieces]
    async with AsyncSessionLocal() as db:
        async with db.begin():
            await db.execute(select(Organization.id).where(Organization.id == organization_id).with_for_update())
            current = await target(db, organization_id, version_id)
            if v.fingerprint(v.decode(current.payload)) != digest:
                raise EmbeddingUnavailable("source_changed")
            existing = await db.get(VaultSearchIndex, version_id)
            if existing and compatible_index(existing, snapshot) is not None:
                return result
            if (existing.payload if existing else None) != old_payload:
                raise EmbeddingUnavailable("index_changed")
            if existing is None:
                existing = VaultSearchIndex(version_id=version_id)
                db.add(existing)
            existing.embedding_profile = PROFILE_ID
            existing.chunk_profile = CHUNK_PROFILE
            existing.source_digest = digest
            existing.payload = v.encode({"chunks": generated})
            db.add(AuditLog(action="vault.index", resource_type="vault_version", resource_id=str(version_id),
                meta={"organization_id": str(organization_id), "profile": PROFILE_ID, "chunks": len(generated)}))
            result["updated"] = 1
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--organization-id", required=True, type=UUID)
    parser.add_argument("--version-id", required=True, type=UUID)
    parser.add_argument("--max-chunks", type=int, default=16)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--expect-profile")
    args = parser.parse_args()
    if args.apply and args.expect_profile != PROFILE_ID:
        parser.error("--apply requires --expect-profile with the current exact embedding profile")
    try:
        result = asyncio.run(index_version(args.organization_id, args.version_id, apply=args.apply, max_chunks=args.max_chunks))
        print(json.dumps(result, indent=2))
    except (EmbeddingUnavailable, ValueError) as exc:
        parser.exit(1, f"Indexing stopped: {exc}\n")


if __name__ == "__main__":
    main()
