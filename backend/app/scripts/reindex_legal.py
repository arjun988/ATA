"""Plan public-law reindexing; explicit bounded apply only. Never run at startup."""
from __future__ import annotations

import argparse
import asyncio
import json
from datetime import datetime, timezone

from sqlalchemy import select

from app.database.session import AsyncSessionLocal
from app.legal.embeddings import (
    PROFILE_ID, EmbeddingUnavailable, compatible_vector, configuration_status,
    content_digest, embed_text_async,
)
from app.models.legal import LegalChunk


async def reindex(factory=AsyncSessionLocal, *, apply: bool = False, limit: int = 25) -> dict:
    if not 1 <= limit <= 100:
        raise ValueError("limit must be between 1 and 100")
    async with factory() as db:
        rows = (await db.scalars(select(LegalChunk).order_by(LegalChunk.id))).all()
        pending = [row for row in rows if compatible_vector(row) is None]
        eligible = [row for row in pending if 0 < len(row.content.strip()) <= 8000]
        # Store only the selected source snapshot, then close the read transaction.
        batch = [(row.id, row.content, dict(row.meta or {})) for row in eligible[:limit]]
        result = {"mode": "apply" if apply else "plan", "profile": PROFILE_ID,
                  "configuration": configuration_status(), "total": len(rows),
                  "compatible": len(rows) - len(pending), "pending": len(pending),
                  "blocked_inputs": len(pending) - len(eligible), "batch_size": len(batch),
                  "updated": 0, "remaining_after_batch": len(pending) - len(batch)}
    if not apply or not batch:
        return result
    if configuration_status() != "configured_not_probed":
        raise EmbeddingUnavailable(configuration_status())

    # Generate the entire bounded batch before any write. A provider failure
    # leaves old vectors intact; it may still incur provider usage for earlier calls.
    generated = [(row_id, content, meta, await embed_text_async(content, task="RETRIEVAL_DOCUMENT"))
                 for row_id, content, meta in batch]
    async with factory() as db:
        async with db.begin():
            for row_id, content, meta, vector in generated:
                row = await db.scalar(select(LegalChunk).where(LegalChunk.id == row_id).with_for_update())
                if row is None or content_digest(row.content) != content_digest(content):
                    raise EmbeddingUnavailable("source_changed")
                if compatible_vector(row) is not None:
                    continue  # Another job already indexed this same source/profile.
                if (row.meta or {}) != meta:
                    raise EmbeddingUnavailable("index_changed")
                row.embedding = vector
                row.meta = {**meta, "embedding_profile": PROFILE_ID,
                            "embedding_content_sha256": content_digest(content),
                            "embedding_task": "RETRIEVAL_DOCUMENT", "embedding_state": "ready",
                            "embedding_indexed_at": datetime.now(timezone.utc).isoformat()}
                result["updated"] += 1
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="Send public-law text to the configured provider and write a batch")
    parser.add_argument("--limit", type=int, default=25)
    parser.add_argument("--expect-profile", help="Required for apply; copy the exact profile from a reviewed plan")
    args = parser.parse_args()
    if args.apply and args.expect_profile != PROFILE_ID:
        parser.error("--apply requires --expect-profile matching the current reviewed profile")
    if not 1 <= args.limit <= 100:
        parser.error("--limit must be between 1 and 100")
    try:
        print(json.dumps(asyncio.run(reindex(apply=args.apply, limit=args.limit)), indent=2))
    except EmbeddingUnavailable as exc:
        parser.exit(2, f"Reindex stopped without batch writes: {exc.code}\n")


if __name__ == "__main__":
    main()
