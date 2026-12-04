"""Only the author's private drafts; approved history is a separate API."""
import hashlib
import json
from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictInt, model_validator
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert

from app.api.deps import CurrentUser, DbSession
from app.models.diary import MatterDiaryEntry, MatterDiaryReview
from app.models.task import MatterTask
from app.models.time_entry import MatterTimeEntry
from app.services.audit import write_audit
from app.services.case_access import grant_from_case, require_case_access
from app.services.crypto_at_rest import decrypt_text, encrypt_bytes
from app.services.diary_reviews import decode, encode

router = APIRouter(prefix="/cases/{case_id}/time-drafts", tags=["private time"])
SourceKind = Literal["task", "debrief"]


class DraftCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    draft_id: UUID
    work_date: date | None = None
    source_kind: SourceKind | None = None
    source_id: UUID | None = None
    source_version: Annotated[StrictInt, Field(ge=1)] | None = None

    @model_validator(mode="after")
    def paired_source(self):
        provided = [self.source_kind is not None, self.source_id is not None, self.source_version is not None]
        if any(provided) and not all(provided):
            raise ValueError("Provide source kind, ID and version together, or none of them.")
        return self


class DraftContent(BaseModel):
    model_config = ConfigDict(extra="forbid")
    work_date: date | None
    duration_minutes: Annotated[StrictInt, Field(ge=1, le=1440)] | None
    billable: StrictBool | None
    narrative: str = Field(max_length=30000)


class DraftWrite(DraftContent):
    version: int = Field(ge=1)


class DraftAction(BaseModel):
    model_config = ConfigDict(extra="forbid")
    version: int = Field(ge=1)


async def access(db, user, case_id):
    case = await require_case_access(db, user.id, case_id, min_role="editor")
    grant = grant_from_case(case)
    if not grant or grant.folder_id:
        raise HTTPException(403, "Private time capture requires edit access to the whole matter.")


def scope(user, case_id):
    return (MatterTimeEntry.organization_id == user.organization_id,
        MatterTimeEntry.case_id == case_id, MatterTimeEntry.user_id == user.id)


async def owned(db, user, case_id, draft_id, *, lock=False):
    await access(db, user, case_id)
    query = select(MatterTimeEntry).where(*scope(user, case_id), MatterTimeEntry.id == draft_id)
    if lock:
        query = query.with_for_update()
    row = await db.scalar(query)
    if not row:
        raise HTTPException(404, "Time draft not found")
    return row


def require_draft(row):
    if row.status != "draft":
        raise HTTPException(409, "This time draft is no longer editable. Refresh drafts and approved history to continue.")


def encrypted(value):
    return encrypt_bytes(value.encode("utf-8")).decode("utf-8")


def content(row):
    return {"work_date": row.work_date, "duration_minutes": row.duration_minutes,
        "billable": row.billable, "narrative": decrypt_text(row.narrative) or ""}


def summary(row):
    value = content(row)
    return {"id": row.id, "case_id": row.case_id, "status": row.status, "version": row.version,
        "work_date": row.work_date, "duration_minutes": row.duration_minutes, "billable": row.billable,
        "excerpt": " ".join(value["narrative"].split())[:160], "source_kind": row.source_kind,
        "complete": bool(row.work_date and row.duration_minutes and row.billable is not None and value["narrative"].strip()),
        "created_at": row.created_at, "updated_at": row.updated_at}


def task_source(task):
    title = decrypt_text(task.title) or ""
    description = decrypt_text(task.description) or ""
    return {"kind": "task", "id": str(task.id), "version": task.version, "title": title,
        "text": (title + "\n\n" + description).strip(), "published_version": None,
        "entry_id": None, "approved_at": None, "is_current_version": True, "available": True}


def debrief_source(review, entry_version):
    payload = decode(review)
    return {"kind": "debrief", "id": str(review.id), "version": review.version,
        "title": payload["source"]["title"], "text": payload["approved_text"],
        "published_version": review.published_version, "entry_id": str(review.entry_id),
        "approved_at": review.approved_at.isoformat(), "is_current_version": entry_version == review.published_version,
        "available": True}


async def source_for(db, user, case_id, kind, source_id):
    if kind == "task":
        task = await db.scalar(select(MatterTask).where(MatterTask.id == source_id,
            MatterTask.case_id == case_id, MatterTask.organization_id == user.organization_id))
        return task_source(task) if task else None
    result = (await db.execute(select(MatterDiaryReview, MatterDiaryEntry.version)
        .join(MatterDiaryEntry, MatterDiaryEntry.id == MatterDiaryReview.entry_id).where(
            MatterDiaryReview.id == source_id, MatterDiaryReview.case_id == case_id,
            MatterDiaryReview.organization_id == user.organization_id, MatterDiaryReview.status == "approved",
            MatterDiaryEntry.case_id == case_id, MatterDiaryEntry.organization_id == user.organization_id))).first()
    return debrief_source(*result) if result else None


async def detail(db, user, row):
    source = json.loads(decrypt_text(row.source_snapshot)) if row.source_snapshot else None
    if source:
        current = await source_for(db, user, row.case_id, row.source_kind, row.source_id)
        source["available"] = current is not None
        source["is_current_version"] = bool(current and current["version"] == source["version"] and current["is_current_version"])
    token = hashlib.sha256(json.dumps(source, sort_keys=True).encode()).hexdigest() if source else None
    return {**summary(row), **content(row), "source": source, "source_token": token,
        "replaces_id": row.replaces_id, "correction_reason": decrypt_text(row.correction_reason) if row.correction_reason else None}


async def audit(db, user, row, action):
    await write_audit(db, user_id=user.id, action=action, resource_type="matter_time_entry", resource_id=str(row.id),
        meta={"case_id": str(row.case_id), "organization_id": str(row.organization_id), "version": row.version, "status": row.status})


@router.get("")
async def list_drafts(case_id: UUID, user: CurrentUser, db: DbSession,
    offset: int = Query(0, ge=0), limit: int = Query(20, ge=1, le=100)):
    await access(db, user, case_id)
    filters = (*scope(user, case_id), MatterTimeEntry.status == "draft")
    count, minutes = (await db.execute(select(func.count(), func.coalesce(func.sum(MatterTimeEntry.duration_minutes), 0))
        .select_from(MatterTimeEntry).where(*filters))).one()
    rows = (await db.scalars(select(MatterTimeEntry).where(*filters).order_by(MatterTimeEntry.updated_at.desc(),
        MatterTimeEntry.id.desc()).offset(offset).limit(limit))).all()
    return {"items": [summary(row) for row in rows], "total": count, "unapproved_minutes": minutes}


@router.get("/sources")
async def sources(case_id: UUID, user: CurrentUser, db: DbSession, kind: SourceKind = "task",
    offset: int = Query(0, ge=0), limit: int = Query(10, ge=1, le=30)):
    await access(db, user, case_id)
    if kind == "task":
        filters = (MatterTask.case_id == case_id, MatterTask.organization_id == user.organization_id)
        total = await db.scalar(select(func.count()).select_from(MatterTask).where(*filters))
        rows = (await db.scalars(select(MatterTask).where(*filters).order_by(MatterTask.updated_at.desc(),
            MatterTask.id.desc()).offset(offset).limit(limit))).all()
        items = [task_source(row) for row in rows]
    else:
        filters = (MatterDiaryReview.case_id == case_id, MatterDiaryReview.organization_id == user.organization_id,
            MatterDiaryReview.status == "approved")
        total = await db.scalar(select(func.count()).select_from(MatterDiaryReview).where(*filters))
        rows = (await db.execute(select(MatterDiaryReview, MatterDiaryEntry.version)
            .join(MatterDiaryEntry, MatterDiaryEntry.id == MatterDiaryReview.entry_id).where(*filters)
            .order_by(MatterDiaryReview.approved_at.desc(), MatterDiaryReview.id.desc()).offset(offset).limit(limit))).all()
        items = [debrief_source(review, version) for review, version in rows]
    return {"items": items, "total": total}


@router.get("/{draft_id}")
async def get_draft(case_id: UUID, draft_id: UUID, user: CurrentUser, db: DbSession):
    row = await owned(db, user, case_id, draft_id)
    require_draft(row)
    await audit(db, user, row, "time.draft_read")
    return await detail(db, user, row)


@router.post("", status_code=201)
async def create_draft(case_id: UUID, body: DraftCreate, user: CurrentUser, db: DbSession):
    await access(db, user, case_id)
    fingerprint = hashlib.sha256(json.dumps(body.model_dump(mode="json"), sort_keys=True).encode()).hexdigest()

    async def retry(row):
        if not row or row.creation_fingerprint != fingerprint:
            raise HTTPException(409, "This draft ID is unavailable or was used for another request. Refresh your drafts before starting again.")
        require_draft(row)
        return await detail(db, user, row)

    existing = await db.scalar(select(MatterTimeEntry).where(*scope(user, case_id), MatterTimeEntry.id == body.draft_id))
    if existing:
        return await retry(existing)
    source = None
    if body.source_kind:
        source = await source_for(db, user, case_id, body.source_kind, body.source_id)
        if not source:
            raise HTTPException(404, "Time source not found")
        if source["version"] != body.source_version:
            raise HTTPException(409, "The source changed. Refresh sources and review the latest wording before linking it.")
    row = (await db.execute(insert(MatterTimeEntry).values(id=body.draft_id, organization_id=user.organization_id,
        case_id=case_id, user_id=user.id, status="draft", work_date=body.work_date, duration_minutes=None, billable=None,
        narrative=encrypted(source["text"] if source else ""), source_kind=body.source_kind, source_id=body.source_id,
        source_snapshot=encode(source) if source else None, creation_fingerprint=fingerprint, version=1)
        .on_conflict_do_nothing(index_elements=[MatterTimeEntry.id]).returning(MatterTimeEntry))).scalar_one_or_none()
    if not row:
        existing = await db.scalar(select(MatterTimeEntry).where(*scope(user, case_id), MatterTimeEntry.id == body.draft_id))
        return await retry(existing)
    await audit(db, user, row, "time.draft_created")
    return await detail(db, user, row)


@router.put("/{draft_id}")
async def save_draft(case_id: UUID, draft_id: UUID, body: DraftWrite, user: CurrentUser, db: DbSession):
    row = await owned(db, user, case_id, draft_id, lock=True)
    require_draft(row)
    value = body.model_dump(include=set(DraftContent.model_fields))
    if content(row) == value:
        return await detail(db, user, row)
    if row.version != body.version:
        raise HTTPException(409, "This time draft changed in another tab. Your edits have been kept; reopen the saved draft to continue.")
    row.work_date = body.work_date; row.duration_minutes = body.duration_minutes; row.billable = body.billable
    row.narrative = encrypted(body.narrative); row.version += 1
    await db.flush(); await db.refresh(row)
    await audit(db, user, row, "time.draft_saved")
    return await detail(db, user, row)


@router.post("/{draft_id}/discard")
async def discard_draft(case_id: UUID, draft_id: UUID, body: DraftAction, user: CurrentUser, db: DbSession):
    row = await owned(db, user, case_id, draft_id, lock=True)
    if row.status == "discarded":
        return {"id": row.id, "status": row.status, "version": row.version}
    require_draft(row)
    if row.version != body.version:
        raise HTTPException(409, "This time draft changed in another tab. Reopen it before discarding.")
    row.status = "discarded"; row.version += 1
    # Retain an ID/version tombstone to reject delayed writes, but erase discarded content.
    row.narrative = ""; row.source_snapshot = None; row.source_kind = None; row.source_id = None
    row.work_date = None; row.duration_minutes = None; row.billable = None
    row.replaces_id = None; row.correction_reason = None
    await db.flush()
    await audit(db, user, row, "time.draft_discarded")
    return {"id": row.id, "status": row.status, "version": row.version}
