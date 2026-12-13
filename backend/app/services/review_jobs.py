"""Durable explicit review runs and local evidence preparation. Manual cells stay separate."""
from datetime import datetime, timezone
from uuid import UUID
import re

from fastapi import HTTPException
from cryptography.fernet import InvalidToken
from sqlalchemy import select

from app.models.organization import Organization
from app.models.user import User
from app.models.review_desk import ReviewSession, ReviewSource
from app.models.review_jobs import ReviewJob, ReviewJobItem
from app.services import review_desk as review

ACTIVE = ("queued", "running")
ENGINE = "keyword_evidence_v1"
NOTICE = "Local keyword candidates only, not answers. Inspect the source; no matches do not establish absence. Manual answers remain unchanged."


def output(job, row, *, detail=False):
    value = {name: getattr(job, name) for name in (
        "id", "mode", "review_version", "state", "total", "done", "failed", "retry_of_id", "error_code", "created_at", "updated_at")}
    value.update(scope_changed=row.version != job.review_version, notice=NOTICE if job.mode == "evidence" else
        "Generated suggestions from bounded retained text. Exact quotations are checked; interpretations remain unverified until you review them. Manual answers are unchanged.")
    if detail:
        value["scope"] = review.decode(job.scope)
    return value


async def job_for(db, row, job_id):
    job = await db.scalar(select(ReviewJob).where(ReviewJob.id == job_id,
        ReviewJob.session_id == row.id, ReviewJob.organization_id == row.organization_id,
        ReviewJob.author_id == row.author_id).with_for_update())
    if job is None:
        review.missing()
    return job


async def capacity(db, row):
    # Caller holds organization and review locks, so concurrent starts cannot exceed these quotas.
    if row.archived:
        raise HTTPException(409, "Restore the review before starting a run")
    active = (await db.scalars(select(ReviewJob.session_id).where(
        ReviewJob.organization_id == row.organization_id, ReviewJob.state.in_(ACTIVE)))).all()
    if row.id in active:
        raise HTTPException(409, "This review already has an active run. Wait or cancel it first.")
    if len(active) >= 4:
        raise HTTPException(409, "The organization has four active review runs. Try again when one finishes.")


async def existing(db, row, job_id, fingerprint):
    prior = await db.get(ReviewJob, job_id)
    if prior and (prior.session_id != row.id or prior.organization_id != row.organization_id or
                  prior.author_id != row.author_id or prior.request_fingerprint != fingerprint):
        review.conflict()
    return prior


async def enqueue(db, actor, row, job_id, fingerprint, scope, pairs, version, retry_of=None, mode="evidence"):
    await capacity(db, row)
    if not await review.insert_once(db, ReviewJob, id=job_id, session_id=row.id,
        organization_id=row.organization_id, author_id=actor.id, review_version=version,
        scope=review.encode(scope), request_fingerprint=fingerprint, total=len(pairs), retry_of_id=retry_of, mode=mode):
        review.conflict()
    db.add_all([ReviewJobItem(job_id=job_id, organization_id=row.organization_id,
        source_id=UUID(str(source_id)), question_id=UUID(str(question_id)), ordinal=i)
        for i, (source_id, question_id) in enumerate(pairs)])
    review.audit(db, actor, "run_queued", job_id)
    await db.flush()
    return output(await db.get(ReviewJob, job_id), row, detail=True)


async def create(db, actor, case_id, review_id, body):
    row = await review.session(db, actor, case_id, review_id, write=True)
    request = body.model_dump(mode="json")
    if body.mode == "evidence" and not body.acknowledge_provider:
        request.pop("mode")
        request.pop("acknowledge_provider")  # Preserve pre-3B evidence request fingerprints.
        if not body.provider_model:
            request.pop("provider_model")
    fp = review.digest({"action": "evidence_run", **request})
    prior = await existing(db, row, body.id, fp)
    if prior:
        return output(prior, row, detail=True)
    review.check_version(row, body.version)
    if not body.acknowledge_scope:
        raise HTTPException(422, "Confirm the selected saved documents and questions")
    generation = None
    if body.mode == "generated":
        from app.services.review_generation import require_generation
        generation = require_generation(body.acknowledge_provider)
        if body.provider_model != generation:
            raise HTTPException(409, "The model configuration changed. Refresh availability and confirm the displayed model again.")
    saved = review.decode((await review.revision(db, row, row.version)).payload)
    question_map = {q["id"]: q for q in saved["content"]["questions"]}
    if any(str(q) not in question_map for q in body.question_ids) or any(str(s) not in saved["source_ids"] for s in body.source_ids):
        review.missing()
    sources = []
    for source_id in body.source_ids:
        source = await db.scalar(select(ReviewSource).where(ReviewSource.id == source_id,
            ReviewSource.session_id == row.id, ReviewSource.organization_id == row.organization_id))
        if source is None:
            review.missing()
        snapshot = review.decode(source.payload)
        sources.append({"id": str(source.id), "filename": snapshot["filename"], "fingerprint": review.digest(snapshot)})
    scope = {"engine": ENGINE, "questions": [question_map[str(q)] for q in body.question_ids], "sources": sources}
    if generation:
        scope.update(engine="cited_answer_v1", model=generation, provider_acknowledged=True)
    return await enqueue(db, actor, row, body.id, fp, scope,
        [(s, q) for s in body.source_ids for q in body.question_ids], row.version, mode=body.mode)


async def listing(db, actor, case_id, review_id, offset, limit):
    row = await review.session(db, actor, case_id, review_id)
    jobs = (await db.scalars(select(ReviewJob).where(ReviewJob.session_id == row.id,
        ReviewJob.organization_id == row.organization_id, ReviewJob.author_id == actor.id)
        .order_by(ReviewJob.created_at.desc(), ReviewJob.id).offset(offset).limit(limit + 1))).all()
    return {"items": [output(job, row) for job in jobs[:limit]], "has_more": len(jobs) > limit}


async def detail(db, actor, case_id, review_id, job_id, offset, limit):
    row = await review.session(db, actor, case_id, review_id)
    job = await job_for(db, row, job_id)
    items = (await db.scalars(select(ReviewJobItem).where(ReviewJobItem.job_id == job.id,
        ReviewJobItem.organization_id == row.organization_id).order_by(ReviewJobItem.ordinal)
        .offset(offset).limit(limit + 1))).all()
    from app.services.review_decisions import decorate
    values = [{"id": item.id, "source_id": item.source_id,
        "question_id": item.question_id, "state": item.state, "error_code": item.error_code,
        "result": review.decode(item.result) if item.result else None} for item in items[:limit]]
    await decorate(db, row, job, values)
    return {**output(job, row, detail=True), "items": values, "has_more": len(items) > limit}


async def cancel(db, actor, case_id, review_id, job_id):
    row = await review.session(db, actor, case_id, review_id, write=True)
    job = await job_for(db, row, job_id)
    if job.state in ACTIVE:
        job.state = "cancelled"
        job.updated_at = datetime.now(timezone.utc)
        review.audit(db, actor, "run_cancelled", job.id)
        await db.flush()
    return output(job, row, detail=True)


async def retry(db, actor, case_id, review_id, job_id, body):
    row = await review.session(db, actor, case_id, review_id, write=True)
    job = await job_for(db, row, job_id)
    request = body.model_dump(mode="json")
    if not body.acknowledge_provider:
        request.pop("acknowledge_provider")
    if not body.provider_model:
        request.pop("provider_model")
    fp = review.digest({"action": "retry_evidence_run", "parent": str(job.id), **request})
    prior = await existing(db, row, body.id, fp)
    if prior:
        return output(prior, row, detail=True)
    if not body.acknowledge_scope:
        raise HTTPException(422, "Confirm retrying the original saved scope")
    if job.state not in ("failed", "blocked", "cancelled"):
        raise HTTPException(409, "Only interrupted or failed runs may be retried")
    pairs = (await db.execute(select(ReviewJobItem.source_id, ReviewJobItem.question_id).where(
        ReviewJobItem.job_id == job.id, ReviewJobItem.organization_id == row.organization_id,
        ReviewJobItem.state != "prepared").order_by(ReviewJobItem.ordinal))).all()
    if not pairs:
        raise HTTPException(409, "No unfinished document/question pairs remain")
    scope = review.decode(job.scope)
    if job.mode == "generated":
        from app.services.review_generation import require_generation
        if require_generation(body.acknowledge_provider) != scope.get("model") or body.provider_model != scope.get("model"):
            raise HTTPException(409, "The configured model changed. Start a new run with a fresh scope instead.")
    return await enqueue(db, actor, row, body.id, fp, scope, pairs, job.review_version, job.id, mode=job.mode)


STOP_WORDS = set("a an and are as at be been by did do does each for from had has have how in is it its of on or that the their these this to was were what when where which who why will with would document agreement please identify describe list any all".split())


def candidates(snapshot, question):
    text = snapshot["extracted_text"]
    words = re.findall(r"[\w\u0900-\u097f]+", question["prompt"], re.UNICODE)
    tokens = list(dict.fromkeys(w.lower() for w in words if len(w) >= 3 and w.lower() not in STOP_WORDS))[:12]
    anchors = []
    if tokens:
        pattern = re.compile(r"(?<![\w\u0900-\u097f])(?:" + "|".join(re.escape(t) for t in tokens) + r")(?![\w\u0900-\u097f])", re.IGNORECASE)
        for match in pattern.finditer(text):
            start, end = max(0, match.start() - 180), min(len(text), match.end() + 360)
            if anchors and start < anchors[-1]["end"]:
                continue
            anchors.append({"start": start, "end": end, "quote": text[start:end],
                "pages": [p["number"] for p in snapshot.get("pages", []) if p["start"] < end and p["end"] > start]})
            if len(anchors) == 3:
                break
    return {"status": "keyword_candidates" if anchors else "no_keyword_matches", "tokens": tokens,
        "citations": anchors, "page_locations_available": snapshot.get("page_locations_available", False),
        "needs_review_pages": (snapshot.get("extraction") or {}).get("needs_review_pages", [])}


async def process_one(db):
    """One local bounded pair, atomically committed with progress by the caller.

    No network/model work belongs in this transaction. Future provider jobs need
    leases and fresh authorization checks before publishing their results.
    """
    candidate = (await db.execute(select(ReviewJob.id, ReviewJob.organization_id, ReviewJob.author_id,
        ReviewJob.session_id, ReviewSession.case_id).join(ReviewSession, ReviewSession.id == ReviewJob.session_id)
        .where(ReviewJob.state.in_(ACTIVE), ReviewJob.mode == "evidence").order_by(ReviewJob.updated_at, ReviewJob.id).limit(1))).first()
    if not candidate:
        return False
    await db.execute(select(Organization.id).where(Organization.id == candidate.organization_id).with_for_update())
    actor = await db.get(User, candidate.author_id)
    row, blocked = None, None
    if actor is None or actor.organization_id != candidate.organization_id:
        blocked = "access_lost"
    else:
        try:
            row = await review.session(db, actor, candidate.case_id, candidate.session_id, write=True)
            if row.archived:
                blocked = "review_archived"
        except HTTPException:
            blocked = "access_lost"
    job = await db.scalar(select(ReviewJob).where(ReviewJob.id == candidate.id).with_for_update())
    if job is None or job.state not in ACTIVE:
        return True
    if blocked:
        job.state, job.error_code = "blocked", blocked
    else:
        item = await db.scalar(select(ReviewJobItem).where(ReviewJobItem.job_id == job.id,
            ReviewJobItem.organization_id == job.organization_id, ReviewJobItem.state == "queued")
            .order_by(ReviewJobItem.ordinal).limit(1).with_for_update())
        if item is None:
            job.state, job.error_code = "failed", "incomplete_queue"
        else:
            try:
                scope = review.decode(job.scope)
                if scope["engine"] != ENGINE:
                    raise ValueError("unsupported engine")
                manifest = next(s for s in scope["sources"] if s["id"] == str(item.source_id))
                question = next(q for q in scope["questions"] if q["id"] == str(item.question_id))
                source = await db.scalar(select(ReviewSource).where(ReviewSource.id == item.source_id,
                    ReviewSource.organization_id == job.organization_id, ReviewSource.session_id == job.session_id))
                if source is None:
                    raise ValueError("source unavailable")
                snapshot = review.decode(source.payload)
                if review.digest(snapshot) != manifest["fingerprint"]:
                    raise ValueError("source changed")
                item.result = review.encode(candidates(snapshot, question))
                item.state = "prepared"
            except (ValueError, TypeError, KeyError, StopIteration, UnicodeError, InvalidToken):
                item.state, item.error_code = "failed", "source_or_scope_unavailable"
                job.failed += 1
            job.done += 1
            job.state = ("failed" if job.failed else "prepared") if job.done == job.total else "running"
            if job.state == "failed":
                job.error_code = "pair_failures"
    job.updated_at = datetime.now(timezone.utc)
    if job.state not in ACTIVE and actor is not None:
        review.audit(db, actor, "run_finished", job.id)
    await db.flush()
    return True
