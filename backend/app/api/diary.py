"""Matter-wide diary access follows the existing ACL, never an organization-admin bypass."""
from datetime import date
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert

from app.api.deps import CurrentUser, DbSession
from app.models.diary import MatterDiaryEntry
from app.models.user import User
from app.services.audit import write_audit
from app.services.case_access import grant_from_case, require_case_access
from app.services.crypto_at_rest import decrypt_text, encrypt_bytes
from app.services.diary_reviews import stale_reviews

router = APIRouter(prefix="/cases/{case_id}/diary", tags=["matter diary"])


class DiaryContent(BaseModel):
    entry_date: date
    title: str = Field(min_length=1, max_length=200)
    body: str = Field(min_length=1, max_length=30000)

    @field_validator("title", "body", mode="before")
    @classmethod
    def strip_text(cls, value):
        return value.strip() if isinstance(value, str) else value


class DiaryCreate(DiaryContent):
    # A retry reuses this ID, avoiding duplicate entries after a lost response.
    entry_id: UUID = Field(default_factory=uuid4)


class DiaryUpdate(DiaryContent):
    version: int = Field(ge=1)


async def access(db, user, case_id, *, write=False):
    case = await require_case_access(db, user.id, case_id, min_role="editor" if write else "viewer")
    grant = grant_from_case(case)
    if not grant or grant.folder_id:
        raise HTTPException(403, "The diary requires access to the whole matter, not only a document folder.")
    return grant


def encrypted(value):
    # Encrypt raw text even when it happens to start with the encryption prefix.
    return encrypt_bytes(value.encode("utf-8")).decode("utf-8")


def output(entry, author_name, *, detail=False):
    body = decrypt_text(entry.body) or ""
    data = {"id": entry.id, "case_id": entry.case_id, "entry_date": entry.entry_date,
        "title": decrypt_text(entry.title) or "", "excerpt": " ".join(body.split())[:180],
        "author_id": entry.author_id, "author_name": author_name, "version": entry.version,
        "created_at": entry.created_at, "updated_at": entry.updated_at}
    if detail:
        data["body"] = body
    return data


async def author(db, entry):
    return await db.scalar(select(User.full_name).where(User.id == entry.author_id)) if entry.author_id else None


async def audit(db, user, action, entry):
    await write_audit(db, user_id=user.id, action=action, resource_type="matter_diary",
        resource_id=str(entry.id), meta={"case_id": str(entry.case_id),
        "organization_id": str(user.organization_id), "version": entry.version})


@router.get("")
async def list_entries(case_id: UUID, user: CurrentUser, db: DbSession,
    offset: int = Query(0, ge=0), limit: int = Query(30, ge=1, le=100)):
    grant = await access(db, user, case_id)
    filters = (MatterDiaryEntry.case_id == case_id, MatterDiaryEntry.organization_id == user.organization_id)
    total = await db.scalar(select(func.count()).select_from(MatterDiaryEntry).where(*filters))
    rows = (await db.execute(select(MatterDiaryEntry, User.full_name)
        .outerjoin(User, User.id == MatterDiaryEntry.author_id).where(*filters)
        .order_by(MatterDiaryEntry.entry_date.desc(), MatterDiaryEntry.created_at.desc(), MatterDiaryEntry.id.desc())
        .offset(offset).limit(limit))).all()
    return {"items": [output(entry, name) for entry, name in rows], "total": total,
        "can_write": grant.role in ("owner", "editor")}


@router.get("/{entry_id}")
async def get_entry(case_id: UUID, entry_id: UUID, user: CurrentUser, db: DbSession):
    await access(db, user, case_id)
    entry = await db.scalar(select(MatterDiaryEntry).where(MatterDiaryEntry.id == entry_id,
        MatterDiaryEntry.case_id == case_id, MatterDiaryEntry.organization_id == user.organization_id))
    if not entry:
        raise HTTPException(404, "Diary entry not found")
    await audit(db, user, "diary.read", entry)
    return output(entry, await author(db, entry), detail=True)


@router.post("", status_code=201)
async def create_entry(case_id: UUID, body: DiaryCreate, user: CurrentUser, db: DbSession):
    await access(db, user, case_id, write=True)
    entry = (await db.execute(insert(MatterDiaryEntry).values(id=body.entry_id,
        organization_id=user.organization_id, case_id=case_id, author_id=user.id, updated_by_id=user.id,
        entry_date=body.entry_date, title=encrypted(body.title), body=encrypted(body.body), version=1)
        .on_conflict_do_nothing(index_elements=[MatterDiaryEntry.id]).returning(MatterDiaryEntry))).scalar_one_or_none()
    if not entry:
        entry = await db.get(MatterDiaryEntry, body.entry_id)
        if not entry or entry.organization_id != user.organization_id or entry.case_id != case_id or entry.author_id != user.id:
            raise HTTPException(409, "This entry ID is unavailable. Start a new entry.")
        if entry.entry_date != body.entry_date or decrypt_text(entry.title) != body.title or decrypt_text(entry.body) != body.body:
            raise HTTPException(409, "This entry was already saved with different content. Reload it before editing.")
    else:
        await audit(db, user, "diary.created", entry)
    return output(entry, await author(db, entry), detail=True)


@router.patch("/{entry_id}")
async def update_entry(case_id: UUID, entry_id: UUID, body: DiaryUpdate, user: CurrentUser, db: DbSession):
    await access(db, user, case_id, write=True)
    entry = await db.scalar(select(MatterDiaryEntry).where(MatterDiaryEntry.id == entry_id,
        MatterDiaryEntry.case_id == case_id, MatterDiaryEntry.organization_id == user.organization_id).with_for_update())
    if not entry:
        raise HTTPException(404, "Diary entry not found")
    if entry.version != body.version:
        # An identical retry is safe, but a stale edit never overwrites another writer.
        if entry.entry_date == body.entry_date and decrypt_text(entry.title) == body.title and decrypt_text(entry.body) == body.body:
            return output(entry, await author(db, entry), detail=True)
        raise HTTPException(409, "This entry changed since you opened it. Your text has been kept. Reload the saved entry or save your text as a new entry.")
    entry.entry_date = body.entry_date
    entry.title = encrypted(body.title)
    entry.body = encrypted(body.body)
    entry.updated_by_id = user.id
    entry.version += 1
    await stale_reviews(db, entry.id)
    await db.flush()
    await db.refresh(entry)
    await audit(db, user, "diary.updated", entry)
    return output(entry, await author(db, entry), detail=True)
