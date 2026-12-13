"""Manual private reviews with immutable sources. No providers or upload mutation."""
from fastapi import HTTPException
from sqlalchemy import func, select

from app.models.audit import AuditLog
from app.models.case import Case
from app.models.matter import CaseShare
from app.models.research import UploadedDocument
from app.models.review_desk import ReviewRevision, ReviewSession, ReviewSource
from app.models.user import User
from app.services.case_access import grant_from_case, require_case_access
from app.services.crypto_at_rest import decrypt_text
# Reuse existing storage primitives and organization/membership lock ordering.
from app.services.drafting_studio import decode, digest, encode, insert_once, lock_actor

MAX_SOURCES = 100
MAX_SOURCE_CHARS = 200_000
MAX_REVIEW_CHARS = 2_000_000
RETENTION_NOTICE = (
    "This creates a retained private text copy in this review. Deleting the original upload "
    "does not delete that copy. Whole-matter access is still required. References use extracted "
    "text character offsets; page references are present only when explicitly recorded during extraction. No AI processing occurs."
)


def missing():
    raise HTTPException(404, "Review Desk resource not found")


def conflict():
    raise HTTPException(409, "This review or request changed. Refresh before saving; keep your unsaved work.")


def check_version(row, expected):
    if row.version != expected:
        conflict()


def audit(db, actor, action, row_id):
    db.add(AuditLog(user_id=actor.id, action=f"review_desk.{action}", resource_type="review_desk",
        resource_id=str(row_id), meta={"organization_id": str(actor.organization_id)}))


async def matter_access(db, actor, case_id, *, write=False):
    await lock_actor(db, actor)
    await db.execute(select(Case.id).where(Case.id == case_id).with_for_update())
    await db.execute(select(CaseShare.id).where(CaseShare.case_id == case_id,
        CaseShare.grantee_user_id == actor.id).with_for_update())
    case = await require_case_access(db, actor.id, case_id, min_role="editor" if write else "viewer")
    grant = grant_from_case(case)
    if not grant or grant.folder_id:
        raise HTTPException(403, "Review Desk requires access to the whole matter")


async def session(db, actor, case_id, session_id, *, write=False):
    await matter_access(db, actor, case_id, write=write)
    row = await db.scalar(select(ReviewSession).where(ReviewSession.id == session_id,
        ReviewSession.case_id == case_id, ReviewSession.organization_id == actor.organization_id,
        ReviewSession.author_id == actor.id).with_for_update())
    if row is None:
        missing()
    return row


async def revision(db, row, number):
    rev = await db.scalar(select(ReviewRevision).where(ReviewRevision.session_id == row.id,
        ReviewRevision.organization_id == row.organization_id, ReviewRevision.number == number))
    if rev is None:
        missing()
    return rev


async def session_out(db, row, *, number=None, summary=False):
    rev = await revision(db, row, row.version if number is None else number)
    saved = decode(rev.payload)
    result = {"id": row.id, "case_id": row.case_id, "author_id": row.author_id,
        "version": row.version, "revision": rev.number, "archived": row.archived,
        "created_at": row.created_at, "saved_at": rev.created_at,
        "source_count": len(saved["source_ids"]), "question_count": len(saved["content"]["questions"])}
    if summary:
        return {**result, "title": saved["content"]["title"]}
    return {**result, **saved, "revision_archived": saved["archived"], "archived": row.archived}


async def create(db, actor, case_id, body):
    await matter_access(db, actor, case_id, write=True)
    fp = digest(body.model_dump(mode="json"))
    added = await insert_once(db, ReviewSession, id=body.id, organization_id=actor.organization_id,
        case_id=case_id, author_id=actor.id, creation_fingerprint=fp, version=1, archived=False)
    row = await db.get(ReviewSession, body.id)
    if not added:
        if (row.organization_id != actor.organization_id or row.author_id != actor.id or
                row.case_id != case_id or row.creation_fingerprint != fp or row.version != 1):
            conflict()
    else:
        if not await insert_once(db, ReviewRevision, id=body.id, session_id=row.id,
            organization_id=actor.organization_id, number=1, request_fingerprint=fp,
            payload=encode({"content": body.content.model_dump(mode="json"), "source_ids": [], "archived": False})):
            conflict()
        audit(db, actor, "created", row.id)
    return await session_out(db, row)


async def prior_request(db, row, request_id, fp):
    prior = await db.get(ReviewRevision, request_id)
    if prior:
        if (prior.session_id != row.id or prior.organization_id != row.organization_id or
                prior.request_fingerprint != fp or prior.number != row.version):
            conflict()
    return prior


async def append_revision(db, actor, row, request_id, fp, value):
    if not await insert_once(db, ReviewRevision, id=request_id, session_id=row.id,
        organization_id=row.organization_id, number=row.version + 1,
        payload=encode(value), request_fingerprint=fp):
        conflict()
    row.version += 1
    row.archived = value["archived"]
    await db.flush()
    audit(db, actor, "revision_saved", row.id)


async def save(db, actor, case_id, session_id, body):
    row = await session(db, actor, case_id, session_id, write=True)
    fp = digest({"action": "save", **body.model_dump(mode="json")})
    if await prior_request(db, row, body.request_id, fp):
        return await session_out(db, row)
    check_version(row, body.version)
    old = decode((await revision(db, row, row.version)).payload)
    if row.archived and (body.archived or old["content"] != body.content.model_dump(mode="json")):
        raise HTTPException(409, "Restore the review without changing its content before editing")
    await append_revision(db, actor, row, body.request_id, fp,
        {"content": body.content.model_dump(mode="json"), "source_ids": old["source_ids"], "archived": body.archived})
    return await session_out(db, row)


def source_query(actor, case_id):
    return select(UploadedDocument).join(User, User.id == UploadedDocument.user_id).where(
        UploadedDocument.case_id == case_id, User.organization_id == actor.organization_id)


async def snapshot(db, actor, case_id, source_id):
    # Parent/membership locks are acquired by every caller before locking the upload.
    doc = await db.scalar(source_query(actor, case_id).where(UploadedDocument.id == source_id)
        .with_for_update(of=UploadedDocument).execution_options(populate_existing=True))
    if doc is None:
        missing()
    try:
        text = decrypt_text(doc.extracted_text) or ""
    except (ValueError, UnicodeError) as exc:
        raise HTTPException(409, "Source text cannot be read; check local encryption configuration") from exc
    if not text.strip():
        raise HTTPException(422, "No extracted text is available. OCR/extraction is needed before adding this source.")
    if len(text) > MAX_SOURCE_CHARS:
        raise HTTPException(422, "Source exceeds the 200,000 character limit; it has not been truncated or attached")
    prepared = decode(doc.analysis["review_preparation"]) if (doc.analysis or {}).get("review_preparation") else None
    if prepared and prepared.get("extracted_text") != text:
        raise HTTPException(409, "Prepared text changed; page references cannot be reused")
    return {"source_document_id": str(doc.id), "source_version": doc.version,
        "filename": doc.filename, "content_type": doc.content_type, "extracted_text": text,
        "reference_basis": "extracted_text_characters", "page_locations_available": bool(prepared and prepared.get("page_locations_available")),
        **({"pages": prepared["pages"], "extraction": prepared["extraction"]} if prepared else {})}


async def preview(db, actor, case_id, source_id):
    await matter_access(db, actor, case_id, write=True)
    value = await snapshot(db, actor, case_id, source_id)
    audit(db, actor, "source_previewed", source_id)
    return {"snapshot": value, "source_token": digest(value), "notice": RETENTION_NOTICE}


async def attach(db, actor, case_id, session_id, body):
    row = await session(db, actor, case_id, session_id, write=True)
    fp = digest({"action": "attach", **body.model_dump(mode="json")})
    if await prior_request(db, row, body.request_id, fp):
        return await session_out(db, row)
    check_version(row, body.version)
    if row.archived:
        raise HTTPException(409, "Restore this review before adding sources")
    if not body.acknowledge_retention:
        raise HTTPException(422, "Acknowledge retaining a private source copy before adding it")
    value = await snapshot(db, actor, case_id, body.source_document_id)
    if digest(value) != body.source_token:
        raise HTTPException(409, "Source changed. Preview it again before adding it")
    count, size = (await db.execute(select(func.count(), func.coalesce(func.sum(ReviewSource.character_count), 0))
        .select_from(ReviewSource).where(ReviewSource.session_id == row.id,
            ReviewSource.organization_id == actor.organization_id))).one()
    if count >= MAX_SOURCES or size + len(value["extracted_text"]) > MAX_REVIEW_CHARS:
        raise HTTPException(422, "Review limit reached: 100 sources or 2,000,000 extracted characters")
    if not await insert_once(db, ReviewSource, id=body.request_id, session_id=row.id,
        organization_id=actor.organization_id, source_document_id=body.source_document_id,
        character_count=len(value["extracted_text"]), payload=encode(value)):
        raise HTTPException(409, "Source is already retained or this request identifier is already used")
    old = decode((await revision(db, row, row.version)).payload)
    await append_revision(db, actor, row, body.request_id, fp,
        {**old, "source_ids": [*old["source_ids"], str(body.request_id)]})
    audit(db, actor, "source_retained", body.request_id)
    return await session_out(db, row)


async def retained_source(db, actor, case_id, session_id, source_id):
    row = await session(db, actor, case_id, session_id)
    source = await db.scalar(select(ReviewSource).where(ReviewSource.id == source_id,
        ReviewSource.session_id == row.id, ReviewSource.organization_id == actor.organization_id))
    if source is None:
        missing()
    audit(db, actor, "source_read", source.id)
    return {"id": source.id, "created_at": source.created_at, "snapshot": decode(source.payload),
        "notice": RETENTION_NOTICE}
