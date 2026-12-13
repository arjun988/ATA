"""Manual cells; saved question snapshots and exact retained-source quotations."""
from uuid import UUID
from fastapi import HTTPException
from sqlalchemy import select

from app.models.review_desk import ReviewCellRevision, ReviewSource
from app.services import review_desk as review


async def save(db, actor, case_id, review_id, source_id, question_id, body):
    row = await review.session(db, actor, case_id, review_id, write=True)
    fp = review.digest({"action": "manual_cell", "source_id": str(source_id), "question_id": str(question_id), **body.model_dump(mode="json")})
    if await review.prior_request(db, row, body.request_id, fp):
        return await review.session_out(db, row)
    review.check_version(row, body.version)
    if row.archived:
        raise HTTPException(409, "Restore this review before editing answers")
    if not body.acknowledge_review:
        raise HTTPException(422, "Review this manual entry and its source references before saving")
    old = review.decode((await review.revision(db, row, row.version)).payload)
    question = next((q for q in old["content"]["questions"] if q["id"] == str(question_id)), None)
    if not question or str(source_id) not in old["source_ids"]:
        review.missing()
    source = await db.scalar(select(ReviewSource).where(ReviewSource.id == source_id,
        ReviewSource.session_id == row.id, ReviewSource.organization_id == actor.organization_id))
    if source is None:
        review.missing()
    snapshot = review.decode(source.payload)
    if body.status == "answered" and question["answer_type"] == "yes_no" and body.answer not in ("Yes", "No"):
        raise HTTPException(422, "Use Yes or No, or select not found / not applicable")
    citations = []
    for citation in body.citations:
        if snapshot["extracted_text"][citation.start:citation.end] != citation.quote:
            raise HTTPException(422, "Quotation does not match the retained source at these offsets")
        pages = [p["number"] for p in snapshot.get("pages", [])
            if p["start"] < citation.end and p["end"] > citation.start]
        citations.append({**citation.model_dump(), "pages": pages})
    value = {"origin": "manual", "status": body.status, "answer": body.answer, "notes": body.notes,
        "citations": citations, "question": question, "question_fingerprint": review.digest(question),
        "source_fingerprint": review.digest(snapshot)}
    if not await review.insert_once(db, ReviewCellRevision, id=body.request_id, session_id=row.id,
        organization_id=actor.organization_id, source_id=source_id, question_id=question_id,
        review_version=row.version + 1, payload=review.encode(value)):
        review.conflict()
    await review.append_revision(db, actor, row, body.request_id, fp, old)
    review.audit(db, actor, "manual_cell_saved", body.request_id)
    return await review.session_out(db, row)


async def grid(db, actor, case_id, review_id, number, offset, limit):
    row = await review.session(db, actor, case_id, review_id)
    rev = await review.revision(db, row, row.version if number is None else number)
    saved = review.decode(rev.payload)
    ids = [UUID(s) for s in saved["source_ids"][offset:offset + limit]]
    questions = saved["content"]["questions"]
    sources, cells = [], []
    if ids:
        rows = (await db.scalars(select(ReviewSource).where(ReviewSource.id.in_(ids),
            ReviewSource.session_id == row.id, ReviewSource.organization_id == actor.organization_id))).all()
        by_id = {s.id: s for s in rows}
        for source_id in ids:
            source = by_id.get(source_id)
            if source is None:
                review.missing()
            snapshot = review.decode(source.payload)
            sources.append({"id": source.id, "filename": snapshot["filename"]})
        # PostgreSQL DISTINCT ON selects the last cell state at this saved review revision.
        rows = (await db.scalars(select(ReviewCellRevision).where(
            ReviewCellRevision.session_id == row.id, ReviewCellRevision.organization_id == actor.organization_id,
            ReviewCellRevision.source_id.in_(ids), ReviewCellRevision.review_version <= rev.number)
            .distinct(ReviewCellRevision.source_id, ReviewCellRevision.question_id)
            .order_by(ReviewCellRevision.source_id, ReviewCellRevision.question_id, ReviewCellRevision.review_version.desc()))).all()
        current = {q["id"]: q for q in questions}
        for cell in rows:
            question = current.get(str(cell.question_id))
            if question is None:
                continue
            value = review.decode(cell.payload)
            cells.append({"id": cell.id, "source_id": cell.source_id, "question_id": cell.question_id,
                "review_version": cell.review_version, "created_at": cell.created_at, **value,
                "stale": value["question_fingerprint"] != review.digest(question)})
    return {"version": row.version, "revision": rev.number, "questions": questions,
        "sources": sources, "cells": cells, "total_sources": len(saved["source_ids"])}
