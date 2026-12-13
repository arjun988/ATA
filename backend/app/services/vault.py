"""Vault ACLs and immutable publication snapshots. No AI calls or implicit ingestion."""
import hashlib
import json
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import and_, exists, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit import AuditLog
from app.models.case import Case
from app.models.organization import Organization
from app.models.research import UploadedDocument
from app.models.user import User
from app.models.vault import VaultCollection, VaultDocument, VaultGrant, VaultVersion
from app.services.crypto_at_rest import decrypt_text, encrypt_bytes


def canonical(value: dict) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def fingerprint(value: dict) -> str:
    return hashlib.sha256(canonical(value).encode("utf-8")).hexdigest()


def encode(value: dict) -> str:
    return encrypt_bytes(canonical(value).encode("utf-8")).decode("utf-8")


def decode(value: str) -> dict:
    return json.loads(decrypt_text(value))


def not_found():
    raise HTTPException(404, "Vault resource not found")


def check_version(actual: int, expected: int):
    if actual != expected:
        raise HTTPException(409, "This resource changed. Refresh and review before saving.")


def audit(db: AsyncSession, actor: User, action: str, resource_id: UUID, **meta):
    db.add(AuditLog(user_id=actor.id, action=f"vault.{action}", resource_type="vault",
        resource_id=str(resource_id), meta={"organization_id": str(actor.organization_id), **meta}))


async def lock_actor(db: AsyncSession, actor: User):
    """Same lock order as membership changes and account deletion: organization first."""
    org_id = actor.organization_id
    await db.execute(select(Organization.id).where(Organization.id == org_id).with_for_update())
    fresh = (await db.execute(select(User).where(User.id == actor.id,
        User.organization_id == org_id, User.is_active.is_(True), User.deleted_at.is_(None),
        User.email_verified_at.is_not(None)).execution_options(populate_existing=True))).scalar_one_or_none()
    if fresh is None:
        raise HTTPException(401, "User inactive or missing")


def accessible(actor: User):
    grant = exists(select(VaultGrant.user_id).where(
        VaultGrant.organization_id == actor.organization_id,
        VaultGrant.collection_id == VaultCollection.id, VaultGrant.user_id == actor.id))
    return and_(VaultCollection.organization_id == actor.organization_id,
        or_(VaultCollection.owner_id == actor.id,
            and_(VaultCollection.archived_at.is_(None),
                or_(VaultCollection.visibility == "organization",
                    and_(VaultCollection.visibility == "restricted", grant)))))


async def collection(db: AsyncSession, actor: User, collection_id: UUID,
                     *, write=False, owner=False, allow_archived=False) -> tuple[VaultCollection, str]:
    if write or owner:
        await lock_actor(db, actor)
    stmt = select(VaultCollection).where(VaultCollection.id == collection_id, accessible(actor))
    if write or owner:
        stmt = stmt.with_for_update()
    row = (await db.execute(stmt)).scalar_one_or_none()
    if row is None:
        not_found()
    role = "owner" if row.owner_id == actor.id else "viewer"
    if role != "owner" and row.visibility != "private":
        granted = await db.scalar(select(VaultGrant.role).where(
            VaultGrant.collection_id == row.id, VaultGrant.organization_id == actor.organization_id,
            VaultGrant.user_id == actor.id))
        role = granted or role
    if owner and role != "owner":
        raise HTTPException(403, "Collection owner access required")
    if write and role not in ("owner", "editor"):
        raise HTTPException(403, "Collection editor access required")
    if row.archived_at and not (allow_archived and role == "owner"):
        not_found()
    return row, role


def collection_out(row: VaultCollection, role: str) -> dict:
    return {"id": row.id, "organization_id": row.organization_id, "owner_id": row.owner_id,
        "visibility": row.visibility, "version": row.version, "role": role,
        "archived_at": row.archived_at, "created_at": row.created_at, **decode(row.payload)}


async def eligible_member(db: AsyncSession, actor: User, user_id: UUID) -> User:
    member = await db.scalar(select(User).where(User.id == user_id,
        User.organization_id == actor.organization_id, User.is_active.is_(True),
        User.deleted_at.is_(None), User.email_verified_at.is_not(None)))
    if member is None:
        raise HTTPException(404, "Active organization member not found")
    return member


async def source_snapshot(db: AsyncSession, actor: User, source_id: UUID, *, lock=False) -> dict:
    # Ownership of a shared matter is required: edit access cannot promote private files.
    stmt = select(UploadedDocument).join(User, User.id == UploadedDocument.user_id).where(
        UploadedDocument.id == source_id, User.organization_id == actor.organization_id)
    doc = (await db.execute(stmt)).scalar_one_or_none()
    if doc is None:
        not_found()
    if doc.case_id:
        case_stmt = select(Case.id).where(Case.id == doc.case_id, Case.user_id == actor.id,
            Case.deleted_at.is_(None))
        if lock:
            case_stmt = case_stmt.with_for_update()
        if await db.scalar(case_stmt) is None:
            not_found()
    elif doc.user_id != actor.id:
        not_found()
    if lock:
        # Match matter operations' parent-before-document lock order. Recheck the
        # source association after acquiring its lock rather than using a stale ORM row.
        case_id, uploader_id = doc.case_id, doc.user_id
        doc = (await db.execute(stmt.with_for_update(of=UploadedDocument)
            .execution_options(populate_existing=True))).scalar_one_or_none()
        if doc is None or doc.case_id != case_id or doc.user_id != uploader_id:
            raise HTTPException(409, "Source changed. Preview and confirm the publication again.")
    text = decrypt_text(doc.extracted_text) or ""
    if not text.strip():
        raise HTTPException(422, "This upload has no extracted text to publish")
    if len(text) > 1_000_000:
        raise HTTPException(422, "Extracted text exceeds the 1,000,000 character publication limit")
    return {"source_document_id": str(doc.id), "source_version": doc.version,
        "filename": doc.filename, "content_type": doc.content_type, "extracted_text": text}


async def document(db: AsyncSession, actor: User, collection_id: UUID, document_id: UUID) -> VaultDocument:
    row = await db.scalar(select(VaultDocument).where(VaultDocument.id == document_id,
        VaultDocument.collection_id == collection_id, VaultDocument.organization_id == actor.organization_id,
        VaultDocument.status == "published"))
    if row is None:
        not_found()
    return row


def document_out(row: VaultDocument) -> dict:
    return {"id": row.id, "collection_id": row.collection_id, "version": row.version,
        "current_version": row.current_version, "status": row.status,
        "created_at": row.created_at, "title": decode(row.title)["title"]}


def version_out(row: VaultVersion, *, content=False) -> dict:
    result = {"id": row.id, "document_id": row.document_id, "number": row.number,
        "published_by_id": row.published_by_id, "created_at": row.created_at}
    if content:
        result["snapshot"] = decode(row.payload)
    return result
