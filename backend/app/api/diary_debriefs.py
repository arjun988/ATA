"""Phase 3A: stateless AI preview from an authorized, versioned diary entry."""
from datetime import datetime, timezone
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.api.diary import access
from app.core.redis import rate_limit
from app.models.diary import MatterDiaryEntry
from app.services.audit import write_audit
from app.services.crypto_at_rest import decrypt_text
from app.services.diary_debrief import (
    PROMPT_VERSION, DebriefSuggestions, DebriefUnavailable, InvalidDebrief, generate_debrief,
)

router = APIRouter(prefix="/cases/{case_id}/diary/{entry_id}/debrief", tags=["matter diary"])


class DebriefRequest(BaseModel):
    version: int = Field(ge=1)


class DebriefPreview(BaseModel):
    preview_id: UUID
    entry_id: UUID
    entry_version: int
    generated_at: datetime
    prompt_version: str
    suggestions: DebriefSuggestions


@router.post("", response_model=DebriefPreview)
async def preview(case_id: UUID, entry_id: UUID, body: DebriefRequest, user: CurrentUser, db: DbSession):
    await access(db, user, case_id, write=True)
    entry = await db.scalar(select(MatterDiaryEntry).where(MatterDiaryEntry.id == entry_id,
        MatterDiaryEntry.case_id == case_id, MatterDiaryEntry.organization_id == user.organization_id))
    if not entry:
        raise HTTPException(404, "Diary entry not found")
    if entry.version != body.version:
        raise HTTPException(409, "This entry changed. Reopen the saved entry before generating suggestions.")
    source = decrypt_text(entry.body) or ""
    if len(source.strip()) < 20:
        raise HTTPException(422, "Add at least 20 characters of debrief detail before structuring it.")
    if not await rate_limit(f"rl:diary-debrief:{user.id}", 5):
        raise HTTPException(429, "Please wait a minute before generating another debrief.")
    preview_id = uuid4()
    meta = {"case_id": str(case_id), "organization_id": str(user.organization_id),
        "entry_version": body.version, "preview_id": str(preview_id), "prompt_version": PROMPT_VERSION}

    async def audit(action):
        await write_audit(db, user_id=user.id, action=action, resource_type="matter_diary",
            resource_id=str(entry_id), meta=meta)
        # Preserve request/failure events even when returning an HTTP error.
        # This endpoint has no pending business-data mutations.
        await db.commit()

    await audit("diary.debrief_requested")
    try:
        suggestions = await generate_debrief(source)
    except DebriefUnavailable as exc:
        await audit("diary.debrief_unavailable")
        raise HTTPException(503, str(exc)) from None
    except InvalidDebrief as exc:
        await audit("diary.debrief_invalid")
        raise HTTPException(502, str(exc)) from None

    # Access or the source version may change while the provider is working.
    await db.refresh(user)
    if not user.is_active or user.deleted_at or not user.email_verified_at:
        raise HTTPException(401, "User inactive or missing")
    await access(db, user, case_id, write=True)
    current_version = await db.scalar(select(MatterDiaryEntry.version).where(MatterDiaryEntry.id == entry_id,
        MatterDiaryEntry.case_id == case_id, MatterDiaryEntry.organization_id == user.organization_id))
    if current_version != body.version:
        await audit("diary.debrief_stale")
        raise HTTPException(409, "This entry changed during generation. Reopen it and generate from the latest version.")
    await audit("diary.debrief_generated")
    return DebriefPreview(preview_id=preview_id, entry_id=entry_id, entry_version=body.version,
        generated_at=datetime.now(timezone.utc), prompt_version=PROMPT_VERSION, suggestions=suggestions)
