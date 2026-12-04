"""Explicit self-approval, private correction drafts and retained snapshots."""
import hashlib
import json
from datetime import datetime, timezone
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from pydantic import Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert

from app.api.deps import CurrentUser, DbSession
from app.api.time_entries import DraftAction, audit, content, detail, encrypted, owned, require_draft, scope, summary
from app.models.time_entry import MatterTimeEntry
from app.services.case_access import grant_from_case, require_case_access
from app.services.crypto_at_rest import decrypt_text
from app.services.diary_reviews import encode

router = APIRouter(prefix="/cases/{case_id}/time-records", tags=["approved time"])
HISTORY = ("approved", "voided", "superseded")


class Approval(DraftAction):
    acknowledged: Literal[True]
    source_token: str | None = Field(max_length=64)


class ReasonAction(DraftAction):
    reason: str = Field(min_length=1, max_length=2000)

    @field_validator("reason")
    @classmethod
    def nonblank(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("A correction or void reason is required.")
        return value


class Correction(ReasonAction):
    draft_id: UUID


async def read_access(db, user, case_id):
    case = await require_case_access(db, user.id, case_id)
    grant = grant_from_case(case)
    if not grant or grant.folder_id:
        raise HTTPException(403, "Time history requires access to the whole matter.")


def history_scope(user, case_id):
    return (MatterTimeEntry.organization_id == user.organization_id, MatterTimeEntry.case_id == case_id,
        MatterTimeEntry.status.in_(HISTORY))


def snapshot(row):
    return json.loads(decrypt_text(row.approval_snapshot))


def history_summary(row):
    saved = snapshot(row)
    return {"id": row.id, "status": row.status, "version": row.version, "user_id": saved["actor_id"],
        "author_name": saved["actor_name"], "approved_at": saved["approved_at"],
        "work_date": saved["work_date"], "duration_minutes": saved["duration_minutes"], "billable": saved["billable"],
        "excerpt": " ".join(saved["narrative"].split())[:160], "replaces_id": saved["replaces_id"]}


async def history_detail(db, user, row):
    saved = snapshot(row)
    replacement = await db.scalar(select(MatterTimeEntry.id).where(*history_scope(user, row.case_id),
        MatterTimeEntry.replaces_id == row.id))
    return {**history_summary(row), "snapshot": saved, "replacement_id": replacement,
        "invalidation": json.loads(decrypt_text(row.invalidation_snapshot)) if row.invalidation_snapshot else None}


@router.get("")
async def list_history(case_id: UUID, user: CurrentUser, db: DbSession,
    offset: int = Query(0, ge=0), limit: int = Query(20, ge=1, le=100)):
    await read_access(db, user, case_id)
    filters = history_scope(user, case_id)
    count = await db.scalar(select(func.count()).select_from(MatterTimeEntry).where(*filters))
    billable, non_billable = (await db.execute(select(
        func.coalesce(func.sum(MatterTimeEntry.duration_minutes).filter(MatterTimeEntry.billable.is_(True)), 0),
        func.coalesce(func.sum(MatterTimeEntry.duration_minutes).filter(MatterTimeEntry.billable.is_(False)), 0))
        .where(*filters, MatterTimeEntry.status == "approved"))).one()
    rows = (await db.scalars(select(MatterTimeEntry).where(*filters).order_by(
        MatterTimeEntry.approved_at.desc(), MatterTimeEntry.id.desc()).offset(offset).limit(limit))).all()
    return {"items": [history_summary(row) for row in rows], "total": count,
        "billable_minutes": billable, "non_billable_minutes": non_billable}


@router.get("/{record_id}")
async def get_record(case_id: UUID, record_id: UUID, user: CurrentUser, db: DbSession):
    await read_access(db, user, case_id)
    row = await db.scalar(select(MatterTimeEntry).where(*history_scope(user, case_id), MatterTimeEntry.id == record_id))
    if not row:
        raise HTTPException(404, "Approved time record not found")
    await audit(db, user, row, "time.history_read")
    return await history_detail(db, user, row)


@router.post("/{record_id}/approve")
async def approve(case_id: UUID, record_id: UUID, body: Approval, user: CurrentUser, db: DbSession):
    row = await owned(db, user, case_id, record_id, lock=True)
    if row.status in HISTORY and row.approval_version == body.version:
        return await history_detail(db, user, row)
    require_draft(row)
    if row.version != body.version:
        raise HTTPException(409, "This time draft changed. Save and review the current draft before approval.")
    if not summary(row)["complete"]:
        raise HTTPException(422, "Approval requires a work date, whole minutes, billable choice, and work narrative.")
    reviewed = await detail(db, user, row)
    if reviewed["source_token"] != body.source_token:
        raise HTTPException(409, "The linked source changed. Review its current or historical status before approving.")
    original = None
    if row.replaces_id:
        original = await owned(db, user, case_id, row.replaces_id, lock=True)
        if original.status != "approved":
            raise HTTPException(409, "The original record is no longer active. Discard this replacement and review history.")
    now = datetime.now(timezone.utc)
    actor = {"actor_id": str(user.id), "actor_name": user.full_name}
    saved = {**content(row), "work_date": row.work_date.isoformat(), **actor, "approved_at": now.isoformat(),
        "source": reviewed["source"], "replaces_id": str(row.replaces_id) if row.replaces_id else None,
        "correction_reason": reviewed["correction_reason"]}
    row.approval_snapshot = encode(saved); row.approved_at = now; row.approval_version = body.version
    row.status = "approved"; row.version += 1
    if original:
        original.status = "superseded"; original.version += 1
        original.invalidation_snapshot = encode({**actor, "at": now.isoformat(), "kind": "superseded",
            "reason": reviewed["correction_reason"], "replacement_id": str(row.id), "request_version": original.version - 1})
        await audit(db, user, original, "time.superseded")
    await db.flush()
    await audit(db, user, row, "time.approved")
    return await history_detail(db, user, row)


@router.post("/{record_id}/correction")
async def correction(case_id: UUID, record_id: UUID, body: Correction, user: CurrentUser, db: DbSession):
    # Serialize creation with approval/void of the original; never modify its content.
    original = await owned(db, user, case_id, record_id, lock=True)
    fingerprint = hashlib.sha256(json.dumps({**body.model_dump(mode="json"), "replaces_id": str(record_id)}, sort_keys=True).encode()).hexdigest()
    existing = await db.scalar(select(MatterTimeEntry).where(*scope(user, case_id), MatterTimeEntry.id == body.draft_id))
    if existing:
        if existing.creation_fingerprint != fingerprint:
            raise HTTPException(409, "This draft ID was already used for another request.")
        require_draft(existing)
        return await detail(db, user, existing)
    if original.status != "approved" or original.version != body.version:
        raise HTTPException(409, "This approved record changed. Refresh history before starting a correction.")
    existing = await db.scalar(select(MatterTimeEntry).where(MatterTimeEntry.replaces_id == original.id))
    if existing:
        if existing.user_id != user.id or existing.organization_id != user.organization_id or existing.case_id != case_id:
            raise HTTPException(409, "A replacement already exists.")
        require_draft(existing)
        return await detail(db, user, existing)
    row = (await db.execute(insert(MatterTimeEntry).values(id=body.draft_id, organization_id=user.organization_id,
        case_id=case_id, user_id=user.id, status="draft", work_date=original.work_date,
        duration_minutes=original.duration_minutes, billable=original.billable, narrative=original.narrative,
        source_kind=original.source_kind, source_id=original.source_id, source_snapshot=original.source_snapshot,
        creation_fingerprint=fingerprint, version=1, replaces_id=original.id, correction_reason=encrypted(body.reason))
        .on_conflict_do_nothing().returning(MatterTimeEntry))).scalar_one_or_none()
    if not row:
        raise HTTPException(409, "A correction request already used this ID. Refresh your private drafts.")
    await audit(db, user, row, "time.correction_started")
    return await detail(db, user, row)


@router.post("/{record_id}/void")
async def void_record(case_id: UUID, record_id: UUID, body: ReasonAction, user: CurrentUser, db: DbSession):
    row = await owned(db, user, case_id, record_id, lock=True)
    if row.status == "voided":
        previous = json.loads(decrypt_text(row.invalidation_snapshot))
        if previous["request_version"] == body.version and previous["reason"] == body.reason:
            return await history_detail(db, user, row)
    if row.status != "approved" or row.version != body.version:
        raise HTTPException(409, "This approved record changed. Refresh history before voiding it.")
    row.status = "voided"; row.version += 1
    row.invalidation_snapshot = encode({"actor_id": str(user.id), "actor_name": user.full_name,
        "at": datetime.now(timezone.utc).isoformat(), "kind": "voided", "reason": body.reason,
        "replacement_id": None, "request_version": body.version})
    await db.flush()
    await audit(db, user, row, "time.voided")
    return await history_detail(db, user, row)
