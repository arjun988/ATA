"""Firm Vault 1A: collections, explicit text publication, and retained versions."""
from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import and_, or_, select
from sqlalchemy.exc import IntegrityError

from app.api.deps import CurrentUser, DbSession, enforce_rate_limit
from app.models.user import User
from app.models.case import Case
from app.models.research import UploadedDocument
from app.core.config import get_settings
from app.services.crypto_at_rest import decrypt_text
from app.models.vault import VaultCollection, VaultDocument, VaultGrant, VaultVersion
from app.schemas.vault import ArchiveChange, CollectionCreate, CollectionEdit, MemberChange, MemberLookup, OwnerChange, Publication, Withdrawal
from app.services import vault as v
from app.services import vault_search
from app.schemas.vault import SearchRequest, AnswerRequest
from app.services import vault_answers

router = APIRouter(prefix="/vault", tags=["vault"])


@router.get("/search/status")
async def search_status(user: CurrentUser, response: Response):
    response.headers["Cache-Control"] = "no-store"
    status = vault_search.semantic_status()
    return {"keyword_available": True, "semantic_available": status == "configured_not_probed",
        "semantic_status": status, "max_documents": vault_search.MAX_DOCUMENTS,
        "generation_available": vault_answers.generation_available()}


@router.post("/answers", dependencies=[Depends(enforce_rate_limit)])
async def answer_publications(body: AnswerRequest, user: CurrentUser, db: DbSession, response: Response):
    response.headers["Cache-Control"] = "no-store"
    return await vault_answers.answer(db, user, body)


@router.post("/search", dependencies=[Depends(enforce_rate_limit)])
async def search_publications(body: SearchRequest, user: CurrentUser, db: DbSession, response: Response):
    response.headers["Cache-Control"] = "no-store"
    return await vault_search.search(db, user, body)


@router.get("/search/sources/{version_id}", dependencies=[Depends(enforce_rate_limit)])
async def search_source(version_id: UUID, user: CurrentUser, db: DbSession, response: Response,
                        start: int = Query(..., ge=0), end: int = Query(..., gt=0)):
    response.headers["Cache-Control"] = "no-store"
    return await vault_search.source(db, user, version_id, start, end)


@router.get("/collections")
async def collections(user: CurrentUser, db: DbSession, include_archived: bool = False,
                      offset: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=100)):
    stmt = select(VaultCollection).where(v.accessible(user))
    if not include_archived:
        stmt = stmt.where(VaultCollection.archived_at.is_(None))
    rows = (await db.scalars(stmt.order_by(VaultCollection.created_at.desc(), VaultCollection.id)
        .offset(offset).limit(limit + 1))).all()
    grants = dict((await db.execute(select(VaultGrant.collection_id, VaultGrant.role).where(
        VaultGrant.organization_id == user.organization_id, VaultGrant.user_id == user.id))).all())
    return {"items": [v.collection_out(row, "owner" if row.owner_id == user.id else grants.get(row.id, "viewer"))
        for row in rows[:limit]], "next_offset": offset + limit if len(rows) > limit else None}


@router.post("/collections")
async def create_collection(body: CollectionCreate, user: CurrentUser, db: DbSession):
    await v.lock_actor(db, user)
    digest = v.fingerprint(body.model_dump(mode="json"))
    existing = await db.get(VaultCollection, body.id)
    if existing:
        if (existing.organization_id != user.organization_id or existing.owner_id != user.id
                or existing.created_by_id != user.id or existing.creation_fingerprint != digest):
            raise HTTPException(409, "Collection identifier already used")
        return v.collection_out(existing, "owner")
    row = VaultCollection(id=body.id, organization_id=user.organization_id, owner_id=user.id,
        created_by_id=user.id, visibility=body.visibility, version=1,
        payload=v.encode({"name": body.name, "description": body.description}), creation_fingerprint=digest)
    db.add(row)
    try:
        await db.flush()
    except IntegrityError:
        raise HTTPException(409, "Collection identifier already used")
    v.audit(db, user, "collection.create", row.id, visibility=row.visibility)
    return v.collection_out(row, "owner")


@router.get("/collections/{collection_id}")
async def get_collection(collection_id: UUID, user: CurrentUser, db: DbSession):
    row, role = await v.collection(db, user, collection_id, allow_archived=True)
    return v.collection_out(row, role)


@router.patch("/collections/{collection_id}")
async def edit_collection(collection_id: UUID, body: CollectionEdit, user: CurrentUser, db: DbSession):
    row, role = await v.collection(db, user, collection_id, owner=True)
    v.check_version(row.version, body.version)
    row.payload = v.encode({"name": body.name, "description": body.description})
    row.version += 1
    v.audit(db, user, "collection.edit", row.id, version=row.version)
    return v.collection_out(row, role)


@router.post("/collections/{collection_id}/archive")
async def archive_collection(collection_id: UUID, body: ArchiveChange, user: CurrentUser, db: DbSession):
    row, role = await v.collection(db, user, collection_id, owner=True, allow_archived=True)
    v.check_version(row.version, body.version)
    if bool(row.archived_at) != body.archived:
        row.archived_at = datetime.now(timezone.utc) if body.archived else None
        row.version += 1
        v.audit(db, user, "collection.archive" if body.archived else "collection.restore", row.id, version=row.version)
    return v.collection_out(row, role)


@router.post("/collections/{collection_id}/owner")
async def transfer_owner(collection_id: UUID, body: OwnerChange, user: CurrentUser, db: DbSession):
    row, _ = await v.collection(db, user, collection_id, owner=True, allow_archived=True)
    v.check_version(row.version, body.version)
    await v.eligible_member(db, user, body.user_id)
    if row.owner_id != body.user_id:
        # Do not leave implicit access for the former owner of a private collection.
        for member_id in (row.owner_id, body.user_id):
            grant = await db.get(VaultGrant, (row.id, member_id))
            if grant:
                await db.delete(grant)
        row.owner_id = body.user_id
        row.version += 1
        v.audit(db, user, "collection.transfer", row.id, owner_id=str(row.owner_id), version=row.version)
    return {"id": row.id, "owner_id": row.owner_id, "version": row.version}


@router.get("/collections/{collection_id}/members")
async def members(collection_id: UUID, user: CurrentUser, db: DbSession):
    await v.collection(db, user, collection_id, owner=True, allow_archived=True)
    rows = (await db.execute(select(User.id, User.full_name, User.email, User.is_active, VaultGrant.role)
        .join(VaultGrant, VaultGrant.user_id == User.id).where(
            VaultGrant.collection_id == collection_id, VaultGrant.organization_id == user.organization_id,
            User.organization_id == user.organization_id, User.deleted_at.is_(None))
        .order_by(User.full_name, User.id))).mappings().all()
    return [dict(row) for row in rows]


@router.put("/collections/{collection_id}/members/{member_id}")
async def grant_member(collection_id: UUID, member_id: UUID, body: MemberChange, user: CurrentUser, db: DbSession):
    row, role = await v.collection(db, user, collection_id, owner=True)
    v.check_version(row.version, body.version)
    if row.visibility == "private":
        raise HTTPException(422, "Private collections cannot have member grants")
    if member_id == row.owner_id:
        raise HTTPException(422, "The owner already has full access")
    await v.eligible_member(db, user, member_id)
    grant = await db.get(VaultGrant, (row.id, member_id))
    if grant is None:
        db.add(VaultGrant(collection_id=row.id, organization_id=user.organization_id, user_id=member_id, role=body.role))
    else:
        grant.role = body.role
    row.version += 1
    v.audit(db, user, "member.grant", row.id, member_id=str(member_id), role=body.role, version=row.version)
    return v.collection_out(row, role)


@router.post("/collections/{collection_id}/member-lookup")
async def lookup_member(collection_id: UUID, body: MemberLookup, user: CurrentUser, db: DbSession):
    await v.collection(db, user, collection_id, owner=True, allow_archived=True)
    member = await db.scalar(select(User).where(User.organization_id == user.organization_id,
        User.email == str(body.email).strip().lower(), User.is_active.is_(True),
        User.deleted_at.is_(None), User.email_verified_at.is_not(None)))
    if member is None:
        raise HTTPException(404, "Active organization member not found")
    return {"id": member.id, "full_name": member.full_name, "email": member.email}


@router.get("/collections/{collection_id}/sources")
async def publication_sources(collection_id: UUID, user: CurrentUser, db: DbSession,
                              offset: int = Query(0, ge=0), limit: int = Query(25, ge=1, le=100)):
    await v.collection(db, user, collection_id, write=True)
    rows = (await db.scalars(select(UploadedDocument).join(User, User.id == UploadedDocument.user_id)
        .outerjoin(Case, Case.id == UploadedDocument.case_id).where(
            User.organization_id == user.organization_id,
            or_(and_(UploadedDocument.case_id.is_(None), UploadedDocument.user_id == user.id),
                and_(Case.user_id == user.id, Case.deleted_at.is_(None))))
        .order_by(UploadedDocument.created_at.desc(), UploadedDocument.id)
        .offset(offset).limit(limit + 1))).all()
    items = []
    for doc in rows[:limit]:
        # Do not return analysis or text in a picker; preview requires a fresh ACL check.
        try:
            text = decrypt_text(doc.extracted_text) or ""
            state = "empty" if not text.strip() else "too_large" if len(text) > 1_000_000 else "ready"
        except Exception:
            state = "unavailable"
        items.append({"id": doc.id, "filename": doc.filename, "content_type": doc.content_type,
            "case_id": doc.case_id, "version": doc.version, "created_at": doc.created_at,
            "extraction_state": state})
    return {"items": items, "next_offset": offset + limit if len(rows) > limit else None,
        "max_upload_mb": get_settings().max_upload_mb}


@router.delete("/collections/{collection_id}/members/{member_id}")
async def revoke_member(collection_id: UUID, member_id: UUID, user: CurrentUser, db: DbSession,
                        version: int = Query(..., ge=1)):
    row, role = await v.collection(db, user, collection_id, owner=True, allow_archived=True)
    v.check_version(row.version, version)
    grant = await db.get(VaultGrant, (row.id, member_id))
    if grant:
        await db.delete(grant)
        row.version += 1
        v.audit(db, user, "member.revoke", row.id, member_id=str(member_id), version=row.version)
    # Organization visibility still gives read access; removing a grant only removes editor access there.
    return v.collection_out(row, role)


@router.get("/collections/{collection_id}/sources/{source_id}/publication-preview")
async def publication_preview(collection_id: UUID, source_id: UUID, user: CurrentUser, db: DbSession):
    row, _ = await v.collection(db, user, collection_id, write=True)
    snapshot = await v.source_snapshot(db, user, source_id)
    return {"collection_id": row.id, "collection_version": row.version, "visibility": row.visibility,
        "source_token": v.fingerprint(snapshot), "snapshot": snapshot,
        "notice": "Publishing retains a separate text copy for this collection's audience. Source edits or deletion do not remove it. Withdraw the Vault document to remove reader access."}


@router.post("/collections/{collection_id}/publications")
async def publish(collection_id: UUID, body: Publication, user: CurrentUser, db: DbSession):
    row, _ = await v.collection(db, user, collection_id, write=True)
    digest = v.fingerprint(body.model_dump(mode="json"))
    existing = await db.get(VaultVersion, body.version_id)
    if existing:
        if (existing.organization_id != user.organization_id or existing.collection_id != row.id
                or existing.published_by_id != user.id or existing.publication_fingerprint != digest):
            raise HTTPException(409, "Publication identifier already used")
        doc = await v.document(db, user, row.id, existing.document_id)
        return {"document": v.document_out(doc), "publication": v.version_out(existing)}
    v.check_version(row.version, body.collection_version)
    snapshot = await v.source_snapshot(db, user, body.source_document_id, lock=True)
    if v.fingerprint(snapshot) != body.source_token:
        raise HTTPException(409, "Source changed. Preview and confirm the publication again.")
    doc = await db.get(VaultDocument, body.document_id)
    if body.expected_document_version == 0:
        if doc:
            raise HTTPException(409, "Document identifier already used")
        doc = VaultDocument(id=body.document_id, organization_id=user.organization_id, collection_id=row.id,
            created_by_id=user.id, title=v.encode({"title": body.title}), status="published", version=1, current_version=1)
        db.add(doc)
    else:
        doc = await v.document(db, user, row.id, body.document_id)
        v.check_version(doc.version, body.expected_document_version)
        doc.version += 1
        doc.current_version += 1
        doc.title = v.encode({"title": body.title})
    try:
        # Explicit flush establishes the composite FK parent before inserting the version.
        await db.flush()
        published = VaultVersion(id=body.version_id, organization_id=user.organization_id, collection_id=row.id,
            document_id=doc.id, number=doc.current_version, published_by_id=user.id,
            source_document_id=body.source_document_id, publication_fingerprint=digest,
            payload=v.encode({**snapshot, "title": body.title, "source_token": body.source_token}))
        db.add(published)
        await db.flush()
    except IntegrityError:
        raise HTTPException(409, "Publication or document identifier already used")
    v.audit(db, user, "document.publish", doc.id, collection_id=str(row.id), number=published.number,
        publication_id=str(published.id), collection_version=row.version)
    return {"document": v.document_out(doc), "publication": v.version_out(published)}


@router.get("/collections/{collection_id}/documents")
async def documents(collection_id: UUID, user: CurrentUser, db: DbSession,
                    offset: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=100)):
    await v.collection(db, user, collection_id)
    rows = (await db.scalars(select(VaultDocument).where(VaultDocument.collection_id == collection_id,
        VaultDocument.organization_id == user.organization_id, VaultDocument.status == "published")
        .order_by(VaultDocument.created_at.desc(), VaultDocument.id).offset(offset).limit(limit + 1))).all()
    return {"items": [v.document_out(row) for row in rows[:limit]],
        "next_offset": offset + limit if len(rows) > limit else None}


@router.get("/collections/{collection_id}/documents/{document_id}")
async def get_document(collection_id: UUID, document_id: UUID, user: CurrentUser, db: DbSession):
    await v.collection(db, user, collection_id)
    doc = await v.document(db, user, collection_id, document_id)
    published = await db.scalar(select(VaultVersion).where(VaultVersion.document_id == doc.id,
        VaultVersion.collection_id == collection_id, VaultVersion.organization_id == user.organization_id,
        VaultVersion.number == doc.current_version))
    if published is None:
        v.not_found()
    return {"document": v.document_out(doc), "publication": v.version_out(published, content=True)}


@router.get("/collections/{collection_id}/documents/{document_id}/versions")
async def versions(collection_id: UUID, document_id: UUID, user: CurrentUser, db: DbSession,
                   offset: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=100)):
    await v.collection(db, user, collection_id)
    await v.document(db, user, collection_id, document_id)
    rows = (await db.scalars(select(VaultVersion).where(VaultVersion.document_id == document_id,
        VaultVersion.collection_id == collection_id, VaultVersion.organization_id == user.organization_id)
        .order_by(VaultVersion.number.desc()).offset(offset).limit(limit + 1))).all()
    return {"items": [v.version_out(row) for row in rows[:limit]],
        "next_offset": offset + limit if len(rows) > limit else None}


@router.get("/collections/{collection_id}/documents/{document_id}/versions/{number}")
async def get_version(collection_id: UUID, document_id: UUID, number: int, user: CurrentUser, db: DbSession):
    await v.collection(db, user, collection_id)
    await v.document(db, user, collection_id, document_id)
    row = await db.scalar(select(VaultVersion).where(VaultVersion.document_id == document_id,
        VaultVersion.collection_id == collection_id, VaultVersion.organization_id == user.organization_id,
        VaultVersion.number == number))
    if row is None:
        v.not_found()
    return v.version_out(row, content=True)


@router.post("/collections/{collection_id}/documents/{document_id}/withdraw")
async def withdraw(collection_id: UUID, document_id: UUID, body: Withdrawal, user: CurrentUser, db: DbSession):
    await v.collection(db, user, collection_id, write=True)
    doc = await v.document(db, user, collection_id, document_id)
    v.check_version(doc.version, body.version)
    doc.status = "withdrawn"
    doc.version += 1
    doc.withdrawal = v.encode({"reason": body.reason, "withdrawn_by": str(user.id),
        "withdrawn_at": datetime.now(timezone.utc).isoformat()})
    v.audit(db, user, "document.withdraw", doc.id, collection_id=str(collection_id), version=doc.version)
    return {"id": doc.id, "status": doc.status, "version": doc.version}
