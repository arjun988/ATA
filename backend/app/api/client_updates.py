"""Private email composition and explicit approval. No send or scheduling API."""
import hashlib
import json
from datetime import datetime, timezone
from typing import Literal
from uuid import UUID
from email_validator import validate_email, EmailNotValidError
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from app.api.deps import CurrentUser, DbSession
from app.api.time_entries import debrief_source, source_for
from app.core.redis import rate_limit
from app.models.client_update import MatterClientUpdate as Update
from app.models.diary import MatterDiaryEntry, MatterDiaryReview
from app.services.audit import write_audit
from app.services.case_access import require_case_access, grant_from_case
from app.services.crypto_at_rest import decrypt_text
from app.services.diary_reviews import encode
from app.services.client_updates import Language, PROMPT_VERSION, UpdateUnavailable, InvalidUpdate, generate_update

router = APIRouter(prefix="/cases/{case_id}/client-updates", tags=["client updates"])


class Content(BaseModel):
    model_config = ConfigDict(extra="forbid")
    recipient_name: str = Field(max_length=200)
    recipient_email: str = Field(max_length=320)
    subject: str = Field(max_length=250)
    body: str = Field(max_length=20000)
    language: Language


class Create(BaseModel):
    model_config = ConfigDict(extra="forbid")
    draft_id: UUID
    source_id: UUID | None = None
    source_version: int | None = Field(default=None, ge=1)

    @model_validator(mode="after")
    def paired(self):
        if (self.source_id is None) != (self.source_version is None):
            raise ValueError("Provide source ID and version together.")
        return self


class Action(BaseModel):
    model_config = ConfigDict(extra="forbid")
    version: int = Field(ge=1)


class Write(Content):
    version: int = Field(ge=1)


class Generate(Action):
    request_id: UUID
    source_token: str = Field(min_length=64, max_length=64)


class SuggestionAction(Action):
    choice: Literal["apply", "dismiss"]


class Approve(Action):
    acknowledged: Literal[True]
    source_token: str | None = Field(max_length=64)


class Withdraw(Action):
    reason: str = Field(min_length=1, max_length=2000)


def decode(value):
    return json.loads(decrypt_text(value))


async def access(db, user, case_id, *, write=True):
    case = await require_case_access(db, user.id, case_id, min_role="editor" if write else "viewer")
    grant = grant_from_case(case)
    if not grant or grant.folder_id:
        raise HTTPException(403, "Client updates require access to the whole matter.")


def scope(user, case_id):
    return (Update.organization_id == user.organization_id, Update.case_id == case_id)


async def owned(db, user, case_id, draft_id, *, lock=False):
    await access(db, user, case_id)
    query = select(Update).where(*scope(user, case_id), Update.user_id == user.id, Update.id == draft_id)
    if lock:
        query = query.with_for_update().execution_options(populate_existing=True)
    row = await db.scalar(query)
    if not row:
        raise HTTPException(404, "Client update not found")
    return row


def pending(row, version=None):
    if row.status != "draft":
        raise HTTPException(409, "This draft is no longer editable. Refresh your drafts and approval history.")
    if version is not None and row.version != version:
        raise HTTPException(409, "This draft changed in another tab. Your edits are kept; reopen the saved draft.")


async def audit(db, user, case_id, action, row=None):
    await write_audit(db, user_id=user.id, action=action, resource_type="client_update",
        resource_id=str(row.id if row else case_id), meta={"case_id": str(case_id),
        "organization_id": str(user.organization_id), **({"version": row.version, "status": row.status} if row else {})})


def draft_summary(row):
    value = decode(row.payload)
    return {"id": row.id, "version": row.version, "status": row.status,
        "subject": value["content"]["subject"], "updated_at": row.updated_at, "created_at": row.created_at,
        "has_source": bool(value.get("source")), "has_suggestion": bool(value.get("suggestion"))}


async def detail(db, user, row):
    value = decode(row.payload)
    source = value.get("source")
    if source:
        live = await source_for(db, user, row.case_id, "debrief", UUID(source["id"]))
        source["available"] = live is not None
        source["is_current_version"] = bool(live and live["version"] == source["version"] and live["is_current_version"])
    token = hashlib.sha256(json.dumps(source, sort_keys=True).encode()).hexdigest() if source else None
    return {**draft_summary(row), **value["content"], "source": source, "source_token": token,
        "suggestion": value.get("suggestion"), "generation": value.get("generation")}


def history_detail(row):
    saved = decode(row.approval_snapshot)
    return {"id": row.id, "status": row.status, "version": row.version, "approved_at": row.approved_at,
        "snapshot": saved, "withdrawal": decode(row.withdrawal_snapshot) if row.withdrawal_snapshot else None,
        "delivery_status": "not_sent"}


@router.get("/drafts")
async def drafts(case_id: UUID, user: CurrentUser, db: DbSession, offset: int = Query(0, ge=0), limit: int = Query(20, ge=1, le=50)):
    await access(db, user, case_id)
    filters = (*scope(user, case_id), Update.user_id == user.id, Update.status == "draft")
    total = await db.scalar(select(func.count()).select_from(Update).where(*filters))
    rows = (await db.scalars(select(Update).where(*filters).order_by(Update.updated_at.desc(), Update.id.desc()).offset(offset).limit(limit))).all()
    await audit(db, user, case_id, "client_update.drafts_read")
    return {"items": [draft_summary(row) for row in rows], "total": total}


@router.get("/sources")
async def sources(case_id: UUID, user: CurrentUser, db: DbSession, offset: int = Query(0, ge=0), limit: int = Query(10, ge=1, le=30)):
    await access(db, user, case_id)
    filters = (MatterDiaryReview.organization_id == user.organization_id, MatterDiaryReview.case_id == case_id,
        MatterDiaryReview.status == "approved", MatterDiaryEntry.organization_id == user.organization_id, MatterDiaryEntry.case_id == case_id)
    base = select(MatterDiaryReview, MatterDiaryEntry.version).join(MatterDiaryEntry, MatterDiaryEntry.id == MatterDiaryReview.entry_id).where(*filters)
    total = await db.scalar(select(func.count()).select_from(base.subquery()))
    rows = (await db.execute(base.order_by(MatterDiaryReview.approved_at.desc(), MatterDiaryReview.id.desc()).offset(offset).limit(limit))).all()
    await audit(db, user, case_id, "client_update.sources_read")
    return {"items": [debrief_source(review, version) for review, version in rows], "total": total}


@router.get("/history")
async def history(case_id: UUID, user: CurrentUser, db: DbSession, offset: int = Query(0, ge=0), limit: int = Query(20, ge=1, le=50)):
    await access(db, user, case_id, write=False)
    filters = (*scope(user, case_id), Update.status.in_(["approved", "withdrawn"]))
    total = await db.scalar(select(func.count()).select_from(Update).where(*filters))
    rows = (await db.scalars(select(Update).where(*filters).order_by(Update.approved_at.desc(), Update.id.desc()).offset(offset).limit(limit))).all()
    items = []
    for row in rows:
        saved = decode(row.approval_snapshot)
        items.append({"id": row.id, "status": row.status, "version": row.version, "subject": saved["content"]["subject"],
            "approved_at": row.approved_at, "author_name": saved["actor_name"], "author_id": saved["actor_id"], "delivery_status": "not_sent"})
    await audit(db, user, case_id, "client_update.history_read")
    return {"items": items, "total": total}


@router.get("/history/{update_id}")
async def get_history(case_id: UUID, update_id: UUID, user: CurrentUser, db: DbSession):
    await access(db, user, case_id, write=False)
    row = await db.scalar(select(Update).where(*scope(user, case_id), Update.id == update_id, Update.status.in_(["approved", "withdrawn"])))
    if not row:
        raise HTTPException(404, "Approved update not found")
    await audit(db, user, case_id, "client_update.approval_read", row)
    return history_detail(row)


@router.post("/drafts", status_code=201)
async def create(case_id: UUID, body: Create, user: CurrentUser, db: DbSession):
    await access(db, user, case_id)
    fingerprint = hashlib.sha256(json.dumps(body.model_dump(mode="json"), sort_keys=True).encode()).hexdigest()
    async def retry(row):
        if not row or row.creation_fingerprint != fingerprint:
            raise HTTPException(409, "This draft ID was already used. Refresh your drafts before starting again.")
        pending(row)
        return await detail(db, user, row)
    existing = await db.scalar(select(Update).where(*scope(user, case_id), Update.user_id == user.id, Update.id == body.draft_id))
    if existing:
        return await retry(existing)
    source = None
    if body.source_id:
        source = await source_for(db, user, case_id, "debrief", body.source_id)
        if not source:
            raise HTTPException(404, "Approved debrief not found")
        if source["version"] != body.source_version:
            raise HTTPException(409, "The source changed. Refresh sources before linking it.")
    payload = {"content": {"recipient_name": "", "recipient_email": "", "subject": "", "body": "", "language": "en"}, "source": source}
    row = (await db.execute(insert(Update).values(id=body.draft_id, organization_id=user.organization_id, case_id=case_id,
        user_id=user.id, status="draft", version=1, payload=encode(payload), creation_fingerprint=fingerprint)
        .on_conflict_do_nothing(index_elements=[Update.id]).returning(Update))).scalar_one_or_none()
    if not row:
        existing = await db.scalar(select(Update).where(*scope(user, case_id), Update.user_id == user.id, Update.id == body.draft_id))
        return await retry(existing)
    await audit(db, user, case_id, "client_update.created", row)
    return await detail(db, user, row)


@router.get("/drafts/{draft_id}")
async def get_draft(case_id: UUID, draft_id: UUID, user: CurrentUser, db: DbSession):
    row = await owned(db, user, case_id, draft_id); pending(row)
    await audit(db, user, case_id, "client_update.draft_read", row)
    return await detail(db, user, row)


@router.put("/drafts/{draft_id}")
async def save(case_id: UUID, draft_id: UUID, body: Write, user: CurrentUser, db: DbSession):
    row = await owned(db, user, case_id, draft_id, lock=True); pending(row)
    payload = decode(row.payload); value = body.model_dump(include=set(Content.model_fields))
    if payload["content"] == value:
        return await detail(db, user, row)
    pending(row, body.version)
    payload["content"] = value; row.payload = encode(payload); row.version += 1
    await db.flush(); await db.refresh(row)
    await audit(db, user, case_id, "client_update.saved", row)
    return await detail(db, user, row)


@router.post("/drafts/{draft_id}/discard")
async def discard(case_id: UUID, draft_id: UUID, body: Action, user: CurrentUser, db: DbSession):
    row = await owned(db, user, case_id, draft_id, lock=True)
    if row.status == "discarded":
        return {"id": row.id, "status": row.status}
    pending(row, body.version)
    row.payload = encode({}); row.status = "discarded"; row.version += 1
    await audit(db, user, case_id, "client_update.discarded", row)
    return {"id": row.id, "status": row.status}


@router.post("/drafts/{draft_id}/generate")
async def generate(case_id: UUID, draft_id: UUID, body: Generate, user: CurrentUser, db: DbSession):
    row = await owned(db, user, case_id, draft_id); pending(row)
    payload = decode(row.payload)
    previous = payload.get("generation")
    if previous and previous["request_id"] == str(body.request_id):
        if previous["base_version"] != body.version or previous["source_token"] != body.source_token:
            raise HTTPException(409, "This generation request ID was already used.")
        return await detail(db, user, row)
    pending(row, body.version)
    reviewed = await detail(db, user, row)
    if not reviewed["source"] or reviewed["source_token"] != body.source_token:
        raise HTTPException(409, "Review the linked approved debrief before generating.")
    if payload.get("suggestion"):
        raise HTTPException(409, "Apply or dismiss your saved suggestion before generating another.")
    if not await rate_limit(f"rl:client-update:{user.id}", 5):
        raise HTTPException(429, "Please wait a minute before generating another update.")
    original_org = user.organization_id
    await audit(db, user, case_id, "client_update.generation_requested", row)
    await db.commit()  # No database lock is held during the provider call.
    try:
        suggestion = await generate_update(reviewed["source"]["text"], payload["content"]["language"])
    except (UpdateUnavailable, InvalidUpdate) as exc:
        await audit(db, user, case_id, "client_update.generation_failed", row); await db.commit()
        raise HTTPException(503 if isinstance(exc, UpdateUnavailable) else 502, str(exc)) from None
    await db.refresh(user)
    if user.organization_id != original_org or not user.is_active or user.deleted_at or not user.email_verified_at:
        raise HTTPException(401, "User access changed during generation")
    row = await owned(db, user, case_id, draft_id, lock=True); pending(row)
    payload = decode(row.payload)
    previous = payload.get("generation")
    if previous and previous["request_id"] == str(body.request_id):
        if previous["base_version"] != body.version or previous["source_token"] != body.source_token:
            raise HTTPException(409, "This generation request ID was already used.")
        return await detail(db, user, row)
    pending(row, body.version)
    current = await detail(db, user, row)
    if current["source_token"] != body.source_token:
        raise HTTPException(409, "The source changed during generation. Reopen your draft and review its source status.")
    payload["suggestion"] = suggestion
    payload["generation"] = {"request_id": str(body.request_id), "base_version": body.version,
        "source_token": body.source_token, "prompt_version": PROMPT_VERSION, "generated_at": datetime.now(timezone.utc).isoformat()}
    row.payload = encode(payload); row.version += 1
    await db.flush(); await db.refresh(row)
    await audit(db, user, case_id, "client_update.suggestion_saved", row)
    return await detail(db, user, row)


@router.post("/drafts/{draft_id}/suggestion")
async def resolve_suggestion(case_id: UUID, draft_id: UUID, body: SuggestionAction, user: CurrentUser, db: DbSession):
    row = await owned(db, user, case_id, draft_id, lock=True); pending(row)
    payload = decode(row.payload)
    if payload.get("resolved") == {"version": body.version, "choice": body.choice}:
        return await detail(db, user, row)
    pending(row, body.version)
    suggestion = payload.get("suggestion")
    if not suggestion:
        raise HTTPException(409, "No suggestion is pending. Reopen your saved draft.")
    if body.choice == "apply":
        payload["content"].update({key: suggestion[key] for key in ("subject", "body", "language")})
    payload["suggestion"] = None; payload["resolved"] = {"version": body.version, "choice": body.choice}
    row.payload = encode(payload); row.version += 1
    await db.flush(); await db.refresh(row)
    await audit(db, user, case_id, "client_update.suggestion_" + body.choice, row)
    return await detail(db, user, row)


@router.post("/drafts/{draft_id}/approve")
async def approve(case_id: UUID, draft_id: UUID, body: Approve, user: CurrentUser, db: DbSession):
    row = await owned(db, user, case_id, draft_id, lock=True)
    if row.status in ("approved", "withdrawn") and row.approved_version == body.version:
        return history_detail(row)
    pending(row, body.version)
    value = await detail(db, user, row)
    if value["source_token"] != body.source_token:
        raise HTTPException(409, "The source status changed. Review the saved update again before approving.")
    if value["suggestion"]:
        raise HTTPException(409, "Apply or dismiss the pending suggestion before approval.")
    if not value["subject"].strip() or not value["body"].strip() or any(char in value["subject"] for char in "\r\n"):
        raise HTTPException(422, "Approval requires a one-line subject and an email body.")
    try:
        validate_email(value["recipient_email"].strip(), check_deliverability=False)
    except EmailNotValidError:
        raise HTTPException(422, "Enter one valid recipient email address before approval.") from None
    now = datetime.now(timezone.utc)
    row.approval_snapshot = encode({"content": {key: value[key] for key in Content.model_fields}, "source": value["source"],
        "actor_id": str(user.id), "actor_name": user.full_name, "approved_at": now.isoformat()})
    row.approved_at = now; row.approved_version = body.version; row.status = "approved"; row.version += 1
    await audit(db, user, case_id, "client_update.approved_not_sent", row)
    return history_detail(row)


@router.post("/history/{update_id}/withdraw")
async def withdraw(case_id: UUID, update_id: UUID, body: Withdraw, user: CurrentUser, db: DbSession):
    row = await owned(db, user, case_id, update_id, lock=True)
    reason = body.reason.strip()
    if not reason:
        raise HTTPException(422, "Enter a reason for withdrawing approval.")
    if row.status == "withdrawn":
        previous = decode(row.withdrawal_snapshot)
        if previous["version"] == body.version and previous["reason"] == reason:
            return history_detail(row)
    if row.status != "approved" or row.version != body.version:
        raise HTTPException(409, "This approval changed. Refresh history before withdrawing it.")
    row.withdrawal_snapshot = encode({"reason": reason, "actor_id": str(user.id), "actor_name": user.full_name,
        "at": datetime.now(timezone.utc).isoformat(), "version": body.version})
    row.status = "withdrawn"; row.version += 1
    await audit(db, user, case_id, "client_update.withdrawn", row)
    return history_detail(row)
