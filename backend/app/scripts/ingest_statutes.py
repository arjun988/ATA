"""Seed missing primary-law documents without replacing existing chunks/vectors."""

from __future__ import annotations

import asyncio
import json
import uuid
from pathlib import Path

from sqlalchemy import delete, select

from app.database.session import AsyncSessionLocal
from app.models.legal import LegalChunk, LegalDocument
from app.models.legal_extra import JudgmentNode, StatuteMapEntry, TreatmentEdge

DATA = Path(__file__).resolve().parents[1] / "data" / "statutes"


async def ingest() -> None:
    primary = json.loads((DATA / "primary_law.json").read_text(encoding="utf-8"))
    code_map = json.loads((DATA / "code_map.json").read_text(encoding="utf-8"))
    graph = json.loads((DATA / "treatment_graph.json").read_text(encoding="utf-8"))

    async with AsyncSessionLocal() as db:
        # Primary law docs — upsert by title
        for doc in primary:
            existing = (
                await db.execute(select(LegalDocument).where(LegalDocument.title == doc["title"]))
            ).scalar_one_or_none()
            if existing:
                # Startup is not an update/reindex job. Preserve IDs and citations.
                continue
            else:
                legal_doc = LegalDocument(
                    id=uuid.uuid4(),
                    title=doc["title"],
                    source_url=doc["source_url"],
                    source_authority=doc["source_authority"],
                    jurisdiction=doc.get("jurisdiction") or "India",
                    document_type=doc.get("document_type") or "statute",
                    version_info=doc.get("version_info"),
                    provisions=doc.get("provisions") or [],
                    meta={"curated_seed": True},
                )
                db.add(legal_doc)
                await db.flush()

            for ch in doc.get("chunks") or []:
                content = ch["content"]
                db.add(
                    LegalChunk(
                        id=uuid.uuid4(),
                        document_id=legal_doc.id,
                        content=content,
                        provision_ref=ch.get("provision_ref"),
                        embedding=None,
                        search_tsv=f"{ch.get('provision_ref') or ''} {content}"[:2000],
                        meta={"curated_seed": True, "embedding_state": "pending"},
                    )
                )

        # Statute map
        for row in code_map:
            found = (
                await db.execute(
                    select(StatuteMapEntry).where(
                        StatuteMapEntry.old_ref == row["old_ref"],
                        StatuteMapEntry.new_ref == row["new_ref"],
                    )
                )
            ).scalar_one_or_none()
            if found:
                found.notes = row.get("notes")
                found.act_pair = row["act_pair"]
                found.source_url = row.get("source_url")
            else:
                db.add(
                    StatuteMapEntry(
                        id=uuid.uuid4(),
                        old_ref=row["old_ref"],
                        new_ref=row["new_ref"],
                        act_pair=row["act_pair"],
                        notes=row.get("notes"),
                        source_url=row.get("source_url"),
                    )
                )

        # Treatment graph
        await db.execute(delete(TreatmentEdge))
        for j in graph.get("judgments") or []:
            node = (
                await db.execute(select(JudgmentNode).where(JudgmentNode.cite_key == j["cite_key"]))
            ).scalar_one_or_none()
            if node:
                node.name = j["name"]
                node.citation = j["citation"]
                node.year = j.get("year")
                node.court = j.get("court")
                node.holding = j.get("holding")
                node.source_url = j.get("source_url")
            else:
                db.add(
                    JudgmentNode(
                        id=uuid.uuid4(),
                        cite_key=j["cite_key"],
                        name=j["name"],
                        citation=j["citation"],
                        year=j.get("year"),
                        court=j.get("court"),
                        holding=j.get("holding"),
                        source_url=j.get("source_url"),
                    )
                )
        await db.flush()
        for e in graph.get("edges") or []:
            db.add(
                TreatmentEdge(
                    id=uuid.uuid4(),
                    from_cite_key=e["from"],
                    to_cite_key=e["to"],
                    relation=e["relation"],
                    note=e.get("note"),
                )
            )

        await db.commit()
        print("Ingest complete: primary law, code map, treatment graph.")


if __name__ == "__main__":
    asyncio.run(ingest())
