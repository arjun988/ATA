"""Leased provider calls: no database transaction spans provider I/O."""
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from cryptography.fernet import InvalidToken
from fastapi import HTTPException
from sqlalchemy import exists, or_, select

from app.models.organization import Organization
from app.models.review_desk import ReviewSession, ReviewSource
from app.models.review_jobs import ReviewJob, ReviewJobItem
from app.models.user import User
from app.services import review_desk as review, review_jobs as jobs, review_generation as generation


async def authorize(db, candidate):
    await db.execute(select(Organization.id).where(Organization.id == candidate.organization_id).with_for_update())
    actor = await db.get(User, candidate.author_id)
    if actor is None or actor.organization_id != candidate.organization_id:
        return actor, None, "access_lost"
    try:
        row = await review.session(db, actor, candidate.case_id, candidate.session_id, write=True)
        return actor, row, "review_archived" if row.archived else None
    except HTTPException:
        return actor, None, "access_lost"


def candidate_query():
    return select(ReviewJob.id, ReviewJob.organization_id, ReviewJob.author_id, ReviewJob.session_id,
        ReviewSession.case_id).join(ReviewSession, ReviewSession.id == ReviewJob.session_id)


async def source_scope(db, job, item):
    scope = review.decode(job.scope)
    if scope.get("engine") != generation.ENGINE or not scope.get("provider_acknowledged"):
        raise ValueError("unsupported scope")
    manifest = next(s for s in scope["sources"] if s["id"] == str(item.source_id))
    question = next(q for q in scope["questions"] if q["id"] == str(item.question_id))
    source = await db.scalar(select(ReviewSource).where(ReviewSource.id == item.source_id,
        ReviewSource.organization_id == job.organization_id, ReviewSource.session_id == job.session_id))
    if source is None:
        raise ValueError("source missing")
    snapshot = review.decode(source.payload)
    if review.digest(snapshot) != manifest["fingerprint"]:
        raise ValueError("source changed")
    return scope, question, snapshot


def finish_pair(job, item, result=None, error=None):
    item.state, item.error_code = ("failed" if error else "prepared"), error
    item.result = review.encode(result) if result is not None else None
    item.lease_token, item.lease_expires_at = None, None
    job.done += 1
    job.failed += int(bool(error))
    job.state = ("failed" if job.failed else "prepared") if job.done == job.total else "running"
    job.error_code = "pair_failures" if job.state == "failed" else None
    job.updated_at = datetime.now(timezone.utc)


async def claim_next(db):
    now = datetime.now(timezone.utc)
    eligible = or_(ReviewJobItem.state == "queued", (ReviewJobItem.state == "processing") & (ReviewJobItem.lease_expires_at <= now))
    leased = exists(select(ReviewJobItem.id).where(ReviewJobItem.job_id == ReviewJob.id,
        ReviewJobItem.state == "processing", ReviewJobItem.lease_expires_at > now).correlate(ReviewJob))
    candidate = (await db.execute(candidate_query().join(ReviewJobItem, ReviewJobItem.job_id == ReviewJob.id)
        .where(ReviewJob.mode == "generated", ReviewJob.state.in_(jobs.ACTIVE), eligible, ~leased)
        .order_by(ReviewJob.updated_at, ReviewJob.id, ReviewJobItem.ordinal).limit(1))).first()
    if candidate is None:
        return False, None
    actor, row, blocked = await authorize(db, candidate)
    job = await db.scalar(select(ReviewJob).where(ReviewJob.id == candidate.id).with_for_update())
    if job is None or job.state not in jobs.ACTIVE:
        return True, None
    if blocked:
        job.state, job.error_code, job.updated_at = "blocked", blocked, now
        return True, None
    if await db.scalar(select(ReviewJobItem.id).where(ReviewJobItem.job_id == job.id,
        ReviewJobItem.state == "processing", ReviewJobItem.lease_expires_at > datetime.now(timezone.utc)).limit(1)):
        return False, None
    item = await db.scalar(select(ReviewJobItem).where(ReviewJobItem.job_id == job.id, eligible)
        .order_by(ReviewJobItem.ordinal).limit(1).with_for_update())
    if item is None:
        return False, None
    if item.state == "processing":
        # A crashed/expired call may already have been billed. Never resend it automatically.
        finish_pair(job, item, error="provider_interrupted")
        review.audit(db, actor, "generation_lease_expired", job.id)
        return True, None
    try:
        scope, question, snapshot = await source_scope(db, job, item)
        if generation.require_generation(True) != scope["model"]:
            raise HTTPException(409, "configuration changed")
    except HTTPException:
        job.state, job.error_code, job.updated_at = "blocked", "generation_configuration_changed", now
        return True, None
    except (ValueError, TypeError, KeyError, StopIteration, InvalidToken):
        finish_pair(job, item, error="source_or_scope_unavailable")
        return True, None
    token = uuid4()
    now = datetime.now(timezone.utc)
    item.state, item.lease_token = "processing", token
    item.lease_expires_at = now + timedelta(seconds=90)
    job.state, job.updated_at = "running", now
    review.audit(db, actor, "generation_claimed", job.id)
    return True, {"job_id": job.id, "item_id": item.id, "token": token,
        "model": scope["model"], "question": question, "snapshot": snapshot}


async def publish(db, claim, result, error):
    candidate = (await db.execute(candidate_query().where(ReviewJob.id == claim["job_id"]))).first()
    if candidate is None:
        return
    actor, row, blocked = await authorize(db, candidate)
    job = await db.scalar(select(ReviewJob).where(ReviewJob.id == candidate.id).with_for_update())
    if job is None or job.state not in jobs.ACTIVE:
        return  # Cancelled/terminal work can never be resurrected by a late response.
    item = await db.scalar(select(ReviewJobItem).where(ReviewJobItem.id == claim["item_id"],
        ReviewJobItem.job_id == job.id).with_for_update())
    if item is None or item.state != "processing" or item.lease_token != claim["token"]:
        return
    if blocked:
        job.state, job.error_code, job.updated_at = "blocked", blocked, datetime.now(timezone.utc)
        return
    if item.lease_expires_at <= datetime.now(timezone.utc):
        finish_pair(job, item, error="provider_interrupted")
        return
    try:
        scope, question, snapshot = await source_scope(db, job, item)
        if generation.require_generation(True) != scope["model"]:
            raise HTTPException(409, "configuration changed")
        if snapshot != claim["snapshot"] or question != claim["question"]:
            raise ValueError("scope changed")
    except HTTPException:
        job.state, job.error_code, job.updated_at = "blocked", "generation_configuration_changed", datetime.now(timezone.utc)
        return
    except (ValueError, TypeError, KeyError, StopIteration, InvalidToken):
        result, error = None, "source_or_scope_unavailable"
    finish_pair(job, item, result, error)
    review.audit(db, actor, "generation_result_saved", job.id)


async def process_next(session_factory):
    async with session_factory() as db, db.begin():
        processed, claim = await claim_next(db)
    if claim is not None:
        result, error = await generation.generate(claim)
        async with session_factory() as db, db.begin():
            await publish(db, claim, result, error)
    return processed
