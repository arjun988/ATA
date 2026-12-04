"""Only the signed-in author can recover or change their private draft."""
import json
from datetime import date
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select, text

from app.api.deps import CurrentUser, DbSession
from app.api.diary import access, encrypted
from app.models.diary import MatterDiaryDraft, MatterDiaryEntry
from app.services.audit import write_audit
from app.services.crypto_at_rest import decrypt_text

router = APIRouter(prefix="/cases/{case_id}/diary-draft", tags=["matter diary"])


class DraftContent(BaseModel):
    entry_id: UUID
    entry_version: int | None = Field(default=None, ge=1)
    entry_date: date
    title: str = Field(max_length=200)
    body: str = Field(max_length=30000)


class DraftWrite(BaseModel):
    version: int = Field(ge=0)
    draft: DraftContent


async def owned(db, user, case_id, *, lock=False):
    await access(db, user, case_id, write=True)
    if lock:
        await db.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:scope, 9))"),
            {"scope": f"diary:{user.id}:{case_id}"})
    return await db.scalar(select(MatterDiaryDraft).where(MatterDiaryDraft.case_id == case_id,
        MatterDiaryDraft.user_id == user.id, MatterDiaryDraft.organization_id == user.organization_id))


def output(row):
    return {"version": row.version if row else 0,
        "draft": json.loads(decrypt_text(row.payload)) if row and row.payload else None,
        "updated_at": row.updated_at if row else None}


@router.get("")
async def get_draft(case_id: UUID, user: CurrentUser, db: DbSession):
    return output(await owned(db, user, case_id))


@router.put("")
async def save_draft(case_id: UUID, body: DraftWrite, user: CurrentUser, db: DbSession):
    row = await owned(db, user, case_id, lock=True)
    payload = body.draft.model_dump(mode="json")
    if body.version != (row.version if row else 0):
        if row and row.payload and json.loads(decrypt_text(row.payload)) == payload:
            return output(row)  # Safe retry after a response was lost.
        raise HTTPException(409, "Your private draft changed in another tab. Your current text has been kept.")
    if body.draft.entry_version is not None:
        entry = await db.scalar(select(MatterDiaryEntry.id).where(MatterDiaryEntry.id == body.draft.entry_id,
            MatterDiaryEntry.case_id == case_id, MatterDiaryEntry.organization_id == user.organization_id))
        if not entry:
            raise HTTPException(404, "The diary entry for this draft is no longer available.")
    first_write = not row or row.payload is None
    if not row:
        row = MatterDiaryDraft(user_id=user.id, organization_id=user.organization_id, case_id=case_id, version=0)
        db.add(row)
    row.payload = encrypted(json.dumps(payload, ensure_ascii=False))
    row.version += 1
    await db.flush()
    await db.refresh(row)
    if first_write:
        await write_audit(db, user_id=user.id, action="diary.draft_started", resource_type="matter_diary_draft",
            resource_id=str(row.id), meta={"case_id": str(case_id)})
    return output(row)


@router.delete("")
async def clear_draft(case_id: UUID, user: CurrentUser, db: DbSession, version: int = Query(ge=0)):
    row = await owned(db, user, case_id, lock=True)
    if row and row.payload:
        if row.version != version:
            raise HTTPException(409, "Your private draft changed in another tab. It has not been discarded.")
        row.payload = None
        row.version += 1
        await db.flush()
        await db.refresh(row)
        await write_audit(db, user_id=user.id, action="diary.draft_cleared", resource_type="matter_diary_draft",
            resource_id=str(row.id), meta={"case_id": str(case_id)})
    return output(row)
