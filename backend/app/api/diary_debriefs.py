"""Durable private reviews; approval and diary publication share one transaction."""
from datetime import datetime, timezone
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from app.api.deps import CurrentUser, DbSession
from app.api.diary import access, author, encrypted, output as entry_output
from app.api.diary_drafts import owned as owned_draft
from app.core.redis import rate_limit
from app.models.diary import MatterDiaryEntry, MatterDiaryReview
from app.services.audit import write_audit
from app.services.crypto_at_rest import decrypt_text
from app.services.diary_debrief import PROMPT_VERSION, DebriefUnavailable, InvalidDebrief, generate_debrief
from app.services.diary_reviews import (
    ReviewAction, ReviewApproval, ReviewWrite, decode, encode, initial_items,
    render_selection, stale_reviews, validate_items,
)

router = APIRouter(prefix="/cases/{case_id}/diary/{entry_id}/debrief", tags=["matter diary"])


class DebriefRequest(BaseModel):
    version: int = Field(ge=1)


async def entry_for(db, user, case_id, entry_id, *, write=True, lock=False):
    await access(db, user, case_id, write=write)
    query = select(MatterDiaryEntry).where(MatterDiaryEntry.id == entry_id,
        MatterDiaryEntry.case_id == case_id, MatterDiaryEntry.organization_id == user.organization_id)
    if lock:
        query = query.with_for_update().execution_options(populate_existing=True)
    entry = await db.scalar(query)
    if not entry:
        raise HTTPException(404, "Diary entry not found")
    return entry


async def review_for(db, user, case_id, entry_id, review_id, *, lock=False):
    query = select(MatterDiaryReview).where(MatterDiaryReview.id == review_id,
        MatterDiaryReview.entry_id == entry_id, MatterDiaryReview.case_id == case_id,
        MatterDiaryReview.organization_id == user.organization_id, MatterDiaryReview.user_id == user.id)
    if lock:
        query = query.with_for_update().execution_options(populate_existing=True)
    row = await db.scalar(query)
    if not row:
        raise HTTPException(404, "Review not found")
    return row


def summary(row):
    return {"id": row.id, "entry_id": row.entry_id, "source_version": row.source_version,
        "status": row.status, "version": row.version, "created_at": row.created_at,
        "updated_at": row.updated_at, "approved_at": row.approved_at, "published_version": row.published_version}


def detail(row):
    payload = decode(row)
    return {**summary(row), "source": payload["source"], "suggestions": payload["suggestions"],
        "items": payload["items"], "prompt_version": row.prompt_version,
        "approved_text": payload.get("approved_text"), "approved_by_name": payload.get("approved_by_name")}


async def audit(db, user, row, action):
    await write_audit(db, user_id=user.id, action=action, resource_type="matter_diary_review", resource_id=str(row.id),
        meta={"case_id": str(row.case_id), "entry_id": str(row.entry_id), "source_version": row.source_version,
            "review_version": row.version, "published_version": row.published_version, "status": row.status})


async def require_pending(db, user, entry, row):
    if row.status == "pending" and row.source_version != entry.version:
        row.status = "stale"; row.version += 1
        await audit(db, user, row, "diary.review_stale")
        await db.commit()
    if row.status != "pending":
        raise HTTPException(409, "This review is no longer pending. Reopen the review or generate from the latest diary entry.")


@router.get("")
async def list_reviews(case_id: UUID, entry_id: UUID, user: CurrentUser, db: DbSession,
    offset: int = Query(0, ge=0), limit: int = Query(20, ge=1, le=50)):
    await entry_for(db, user, case_id, entry_id)
    filters = (MatterDiaryReview.entry_id == entry_id, MatterDiaryReview.organization_id == user.organization_id,
        MatterDiaryReview.case_id == case_id, MatterDiaryReview.user_id == user.id)
    total = await db.scalar(select(func.count()).select_from(MatterDiaryReview).where(*filters))
    rows = (await db.scalars(select(MatterDiaryReview).where(*filters)
        .order_by(MatterDiaryReview.created_at.desc(), MatterDiaryReview.id.desc()).offset(offset).limit(limit))).all()
    return {"items": [summary(row) for row in rows], "total": total}


@router.get("/history")
async def history(case_id: UUID, entry_id: UUID, user: CurrentUser, db: DbSession,
    offset: int = Query(0, ge=0), limit: int = Query(10, ge=1, le=30)):
    entry = await entry_for(db, user, case_id, entry_id, write=False)
    filters = (MatterDiaryReview.entry_id == entry_id, MatterDiaryReview.case_id == case_id,
        MatterDiaryReview.organization_id == user.organization_id, MatterDiaryReview.status == "approved")
    total = await db.scalar(select(func.count()).select_from(MatterDiaryReview).where(*filters))
    rows = (await db.scalars(select(MatterDiaryReview).where(*filters)
        .order_by(MatterDiaryReview.approved_at.desc(), MatterDiaryReview.id.desc()).offset(offset).limit(limit))).all()
    items = []
    for row in rows:
        payload = decode(row)
        # Never expose another person's excluded suggestions or private review edits.
        items.append({**summary(row), "approved_by_id": row.approved_by_id,
            "approved_by_name": payload["approved_by_name"], "approved_text": payload["approved_text"],
            "source": payload["source"], "is_current_version": entry.version == row.published_version})
    await write_audit(db, user_id=user.id, action="diary.approval_history_read", resource_type="matter_diary",
        resource_id=str(entry_id), meta={"case_id": str(case_id)})
    return {"items": items, "total": total}


@router.post("")
async def preview(case_id: UUID, entry_id: UUID, body: DebriefRequest, user: CurrentUser, db: DbSession):
    entry = await entry_for(db, user, case_id, entry_id)
    if entry.version != body.version:
        raise HTTPException(409, "This entry changed. Reopen the saved entry before generating suggestions.")
    async def pending():
        return await db.scalar(select(MatterDiaryReview.id).where(MatterDiaryReview.entry_id == entry_id,
            MatterDiaryReview.user_id == user.id, MatterDiaryReview.status == "pending"))
    if await pending():
        raise HTTPException(409, "You already have a pending review. Reopen it or discard it before generating again.")
    source = {"body": decrypt_text(entry.body) or "", "title": decrypt_text(entry.title) or "", "entry_date": entry.entry_date.isoformat()}
    if len(source["body"].strip()) < 20:
        raise HTTPException(422, "Add at least 20 characters of debrief detail before structuring it.")
    if not await rate_limit(f"rl:diary-debrief:{user.id}", 5):
        raise HTTPException(429, "Please wait a minute before generating another debrief.")
    review_id = uuid4()
    meta = {"case_id": str(case_id), "organization_id": str(user.organization_id), "entry_version": body.version,
        "review_id": str(review_id), "prompt_version": PROMPT_VERSION}
    async def generation_audit(action):
        await write_audit(db, user_id=user.id, action=action, resource_type="matter_diary", resource_id=str(entry_id), meta=meta)
        await db.commit()
    await generation_audit("diary.debrief_requested")
    try:
        suggestions = (await generate_debrief(source["body"])).model_dump()
    except DebriefUnavailable as exc:
        await generation_audit("diary.debrief_unavailable")
        raise HTTPException(503, str(exc)) from None
    except InvalidDebrief as exc:
        await generation_audit("diary.debrief_invalid")
        raise HTTPException(502, str(exc)) from None
    await db.refresh(user)
    if not user.is_active or user.deleted_at or not user.email_verified_at:
        raise HTTPException(401, "User inactive or missing")
    # Lock entry before review; generation never holds a lock during the AI call.
    entry = await entry_for(db, user, case_id, entry_id, lock=True)
    if entry.version != body.version:
        await generation_audit("diary.debrief_stale")
        raise HTTPException(409, "This entry changed during generation. Reopen it and generate from the latest version.")
    if await pending():
        await generation_audit("diary.debrief_superseded")
        raise HTTPException(409, "Another tab saved a pending review. Reopen it to continue.")
    row = MatterDiaryReview(id=review_id, organization_id=user.organization_id, case_id=case_id,
        entry_id=entry_id, user_id=user.id, source_version=entry.version, status="pending", version=1,
        prompt_version=PROMPT_VERSION, payload=encode({"source": source, "suggestions": suggestions, "items": initial_items(suggestions)}))
    db.add(row)
    await db.flush(); await db.refresh(row)
    await audit(db, user, row, "diary.review_created")
    return detail(row)


@router.get("/{review_id}")
async def get_review(case_id: UUID, entry_id: UUID, review_id: UUID, user: CurrentUser, db: DbSession):
    await entry_for(db, user, case_id, entry_id)
    row = await review_for(db, user, case_id, entry_id, review_id)
    await audit(db, user, row, "diary.review_read")
    return detail(row)


@router.put("/{review_id}")
async def save_review(case_id: UUID, entry_id: UUID, review_id: UUID, body: ReviewWrite, user: CurrentUser, db: DbSession):
    entry = await entry_for(db, user, case_id, entry_id, lock=True)
    row = await review_for(db, user, case_id, entry_id, review_id, lock=True)
    await require_pending(db, user, entry, row)
    payload = decode(row)
    try:
        items = validate_items(body.items, payload)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    if row.version != body.version:
        if items == payload["items"]:
            return detail(row)
        raise HTTPException(409, "This review changed in another tab. Your text has been kept; reopen the saved review to continue.")
    if items != payload["items"]:
        payload["items"] = items; row.payload = encode(payload); row.version += 1
        await db.flush(); await db.refresh(row)
        await audit(db, user, row, "diary.review_saved")
    return detail(row)


@router.post("/{review_id}/discard")
async def discard_review(case_id: UUID, entry_id: UUID, review_id: UUID, body: ReviewAction, user: CurrentUser, db: DbSession):
    entry = await entry_for(db, user, case_id, entry_id, lock=True)
    row = await review_for(db, user, case_id, entry_id, review_id, lock=True)
    if row.status == "discarded":
        return detail(row)
    await require_pending(db, user, entry, row)
    if row.version != body.version:
        raise HTTPException(409, "This review changed in another tab. Reopen it before discarding.")
    row.status = "discarded"; row.version += 1
    await db.flush(); await db.refresh(row)
    await audit(db, user, row, "diary.review_discarded")
    return detail(row)


@router.post("/{review_id}/approve")
async def approve_review(case_id: UUID, entry_id: UUID, review_id: UUID, body: ReviewApproval, user: CurrentUser, db: DbSession):
    # Same per-user draft lock as draft writes. Never clear or overwrite a private draft.
    private_draft = await owned_draft(db, user, case_id, lock=True)
    entry = await entry_for(db, user, case_id, entry_id, lock=True)
    row = await review_for(db, user, case_id, entry_id, review_id, lock=True)
    if row.status == "approved":
        if row.approved_review_version != body.version:
            raise HTTPException(409, "This review was already approved from a different revision. Reopen its approval history.")
        return {"review_id": row.id, "published_version": row.published_version, "already_published": True,
            "entry": entry_output(entry, await author(db, entry), detail=True)}
    await require_pending(db, user, entry, row)
    if row.version != body.version:
        raise HTTPException(409, "This review changed in another tab. Reopen and review the saved revision before approving.")
    if private_draft and private_draft.payload:
        raise HTTPException(409, "You have a private diary draft for this matter. Recover and save it, or discard it, before publishing a review.")
    payload = decode(row)
    try:
        selected = render_selection(payload["items"], row.source_version)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    published_body = payload["source"]["body"] + "\n\n" + selected
    if len(published_body) > 30000:
        raise HTTPException(422, "The original note and selection exceed 30,000 characters. Shorten or exclude suggestions.")
    entry.body = encrypted(published_body); entry.version += 1; entry.updated_by_id = user.id
    row.status = "approved"; row.approved_review_version = row.version; row.version += 1
    row.approved_by_id = user.id; row.approved_at = datetime.now(timezone.utc); row.published_version = entry.version
    payload["approved_text"] = selected; payload["approved_by_name"] = user.full_name
    row.payload = encode(payload)
    await db.flush()
    await stale_reviews(db, entry.id)
    await db.refresh(entry); await db.refresh(row)
    await audit(db, user, row, "diary.review_approved_and_published")
    await write_audit(db, user_id=user.id, action="diary.updated", resource_type="matter_diary", resource_id=str(entry.id),
        meta={"case_id": str(case_id), "version": entry.version, "review_id": str(row.id)})
    await db.commit()
    return {"review_id": row.id, "published_version": row.published_version, "already_published": False,
        "entry": entry_output(entry, await author(db, entry), detail=True)}
