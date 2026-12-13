"""Immutable human decisions, kept separate from both suggestions and manual cells."""
from fastapi import HTTPException
from cryptography.fernet import InvalidToken
from sqlalchemy import select

from app.models.review_jobs import ReviewDecision, ReviewJobItem
from app.services import review_desk as review, review_jobs as jobs


def output(row):
    return {"id": row.id, "number": row.number, "review_version": row.review_version,
        "created_at": row.created_at, **review.decode(row.payload)}


async def decorate(db, row, job, items):
    if job.mode != "generated" or not items:
        return
    scope = review.decode(job.scope)
    current = review.decode((await review.revision(db, row, row.version)).payload)
    questions = {q["id"]: q for q in current["content"]["questions"]}
    original = {q["id"]: q for q in scope["questions"]}
    rows = (await db.scalars(select(ReviewDecision).where(ReviewDecision.organization_id == row.organization_id,
        ReviewDecision.item_id.in_([i["id"] for i in items])).distinct(ReviewDecision.item_id)
        .order_by(ReviewDecision.item_id, ReviewDecision.number.desc()))).all()
    by_id = {d.item_id: d for d in rows}
    for item in items:
        item["question_changed"] = questions.get(str(item["question_id"])) != original.get(str(item["question_id"]))
        item["decision"] = output(by_id[item["id"]]) if item["id"] in by_id else None


async def context(db, actor, case_id, review_id, job_id, item_id, *, write=False):
    row = await review.session(db, actor, case_id, review_id, write=write)
    job = await jobs.job_for(db, row, job_id)
    item = await db.scalar(select(ReviewJobItem).where(ReviewJobItem.id == item_id,
        ReviewJobItem.job_id == job.id, ReviewJobItem.organization_id == row.organization_id).with_for_update())
    if item is None or job.mode != "generated":
        review.missing()
    return row, job, item


async def save(db, actor, case_id, review_id, job_id, item_id, body):
    row, job, item = await context(db, actor, case_id, review_id, job_id, item_id, write=True)
    fp = review.digest({"item_id": str(item.id), **body.model_dump(mode="json")})
    prior = await db.get(ReviewDecision, body.id)
    if prior:
        if prior.item_id != item.id or prior.organization_id != row.organization_id or prior.request_fingerprint != fp:
            review.conflict()
        return output(prior)
    review.check_version(row, body.version)
    if row.archived or not body.acknowledge_review:
        raise HTTPException(409, "Restore the review and acknowledge your decision before saving")
    if item.state != "prepared" or not item.result:
        raise HTTPException(409, "This pair has no suggestion to review")
    latest = await db.scalar(select(ReviewDecision).where(ReviewDecision.item_id == item.id)
        .order_by(ReviewDecision.number.desc()).limit(1))
    if (latest.number if latest else 0) != body.decision_version:
        raise HTTPException(409, "The reviewer decision changed. Reload before saving; keep your edits.")
    result = review.decode(item.result)
    citations = []
    if body.status == "accepted":
        if result.get("status") not in ("answered", "partial"):
            raise HTTPException(422, "Insufficient or unverified results cannot be accepted. Record a manual answer separately.")
        from app.services.review_generation_jobs import source_scope
        try:
            scope, question, snapshot = await source_scope(db, job, item)
        except (ValueError, TypeError, KeyError, StopIteration, InvalidToken):
            raise HTTPException(409, "The retained source or original scope could not be matched. No decision was saved.") from None
        current = review.decode((await review.revision(db, row, row.version)).payload)
        if question not in current["content"]["questions"] or str(item.source_id) not in current["source_ids"]:
            raise HTTPException(409, "This saved question or source is no longer current. Start a new run before accepting.")
        refs = {c["id"]: c for claim in result["claims"] for c in claim["citations"]}
        for cite_id in body.citation_ids:
            cite = refs.get(cite_id)
            if cite is None or snapshot["extracted_text"][cite["start"]:cite["end"]] != cite["quote"]:
                raise HTTPException(422, "Selected quotation does not match this suggestion's retained source")
            citations.append(cite)
    value = {"status": body.status, "answer": body.answer, "notes": body.notes,
        "citation_ids": body.citation_ids, "citations": citations,
        "suggestion_fingerprint": review.digest(result)}
    number = (latest.number if latest else 0) + 1
    if not await review.insert_once(db, ReviewDecision, id=body.id, item_id=item.id,
        organization_id=row.organization_id, number=number, review_version=row.version,
        payload=review.encode(value), request_fingerprint=fp):
        review.conflict()
    review.audit(db, actor, "generation_decision_saved", body.id)
    await db.flush()
    return output(await db.get(ReviewDecision, body.id))


async def history(db, actor, case_id, review_id, job_id, item_id, offset, limit):
    row, job, item = await context(db, actor, case_id, review_id, job_id, item_id)
    rows = (await db.scalars(select(ReviewDecision).where(ReviewDecision.item_id == item.id,
        ReviewDecision.organization_id == row.organization_id).order_by(ReviewDecision.number.desc())
        .offset(offset).limit(limit + 1))).all()
    return {"items": [output(d) for d in rows[:limit]], "has_more": len(rows) > limit}
