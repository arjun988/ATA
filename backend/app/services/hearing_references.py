"""Opt-in passages for private rehearsals. Callers hold the author and session locks."""
from datetime import datetime, timezone

from cryptography.fernet import InvalidToken
from fastapi import HTTPException
from sqlalchemy import or_, select

from app.models.hearing_prep import HearingReference
from app.models.legal import LegalChunk, LegalDocument
from app.models.research import UploadedDocument
from app.services import review_desk
from app.services.drafting_studio import decode, digest, encode, insert_once

PAGE_SIZE = 10
MAX_REFERENCES = 20


def library():
    # Only the existing shared legal index. No hybrid search, embeddings or provider requests.
    return select(LegalChunk.id, LegalChunk.provision_ref, LegalDocument.title).join(
        LegalDocument, LegalDocument.id == LegalChunk.document_id)


async def search(db, actor, row, body):
    if body.origin == "upload":
        stmt = review_desk.source_query(actor, row.case_id).with_only_columns(
            UploadedDocument.id, UploadedDocument.filename.label("title"), UploadedDocument.version)
        if body.query:
            stmt = stmt.where(UploadedDocument.filename.icontains(body.query, autoescape=True))
        stmt = stmt.order_by(UploadedDocument.created_at.desc(), UploadedDocument.id)
    else:
        stmt = library()
        if body.query:
            stmt = stmt.where(or_(*(col.icontains(body.query, autoescape=True)
                                    for col in (LegalDocument.title, LegalChunk.provision_ref, LegalChunk.content))))
        stmt = stmt.order_by(LegalDocument.title, LegalChunk.provision_ref, LegalChunk.id)
    rows = (await db.execute(stmt.offset(body.offset).limit(PAGE_SIZE + 1))).mappings().all()
    return {"items": [dict(item) for item in rows[:PAGE_SIZE]], "has_more": len(rows) > PAGE_SIZE}


async def preview(db, actor, row, source):
    if source.origin == "upload":
        try:
            # Resolve current same-matter uploads, never another product's private snapshots.
            saved = await review_desk.snapshot(db, actor, row.case_id, source.source_id)
        except (ValueError, InvalidToken) as exc:
            raise HTTPException(409, "Unable to read this upload. Check the local encryption configuration.") from exc
        info = dict(title=saved["filename"], version=saved["source_version"])
        text = saved["extracted_text"]
        pages = saved.get("pages", [])
        gaps = (saved.get("extraction") or {}).get("needs_review_pages", [])
        fingerprint = digest(saved)
    else:
        stmt = library().add_columns(LegalChunk.content, LegalChunk.document_id, LegalDocument.source_url,
            LegalDocument.source_authority, LegalDocument.version_info, LegalDocument.jurisdiction)
        item = (await db.execute(stmt.where(LegalChunk.id == source.source_id).with_for_update())).one_or_none()
        if item is None:
            raise HTTPException(404, "Library passage not found")
        text = item.content
        if not text.strip() or len(text) > review_desk.MAX_SOURCE_CHARS:
            raise HTTPException(422, "This library passage is empty or too large to preview")
        info = dict(title=item.title, provision_ref=item.provision_ref, document_id=str(item.document_id),
                    source_url=item.source_url, publisher=item.source_authority, version_info=item.version_info,
                    jurisdiction=item.jurisdiction)
        pages, gaps = [], []
        fingerprint = digest({"info": info, "text": text})
    info.update(origin=source.origin, source_id=str(source.source_id), fingerprint=fingerprint)
    return {"info": info, "text": text, "pages": pages, "needs_review_pages": gaps,
            "token": digest({"session": str(row.id), "info": info})}


def scoped(row):
    return select(HearingReference).where(HearingReference.session_id == row.id,
                                          HearingReference.organization_id == row.organization_id)


def output(ref):
    return {"id": ref.id, "number": ref.number, "created_at": ref.created_at, **decode(ref.payload)}


async def retained(db, row):
    refs = await db.scalars(scoped(row).order_by(HearingReference.number))
    return [output(ref) for ref in refs]


async def check_ids(db, row, ids):
    if ids:
        existing = await db.scalars(scoped(row).with_only_columns(HearingReference.id).where(HearingReference.id.in_(ids)))
        if set(existing) != set(ids):
            raise HTTPException(422, "Cite only passages retained in this rehearsal")


async def attach(db, actor, row, body):
    fingerprint = digest({"session": str(row.id), **body.model_dump(mode="json")})
    prior = await db.scalar(scoped(row).where(HearingReference.id == body.request_id))
    if prior:
        if prior.request_fingerprint != fingerprint:
            raise HTTPException(409, "This request ID was already used for a different passage")
        return output(prior), False
    if row.version != body.version or row.version > len(decode(row.setup)["questions"]):
        raise HTTPException(409, "The rehearsal has advanced or ended. Reload saved progress.")
    existing = await retained(db, row)
    if len(existing) >= MAX_REFERENCES:
        raise HTTPException(422, "This rehearsal already has 20 retained passages")
    source = body.source
    if source.origin == "manual":
        info = source.model_dump(mode="json")
    else:
        current = await preview(db, actor, row, source)
        if current["token"] != source.token:
            raise HTTPException(409, "The source has changed. Preview it again and reselect your passage.")
        if current["text"][source.start:source.end] != body.quote:
            raise HTTPException(422, "The selected text differs from the source at these offsets")
        info = current["info"]
        info.update(start=source.start, end=source.end,
                    pages=[p["number"] for p in current["pages"]
                           if p["start"] < source.end and p["end"] > source.start and p["start"] < p["end"]],
                    needs_review_pages=current["needs_review_pages"])
    value = dict(source=info, quote=body.quote, kind=body.kind, stance=body.stance,
                 note=body.note.strip(), added_at_version=row.version)
    if any(all(ref[k] == value[k] for k in ("source", "quote", "kind", "stance", "note")) for ref in existing):
        raise HTTPException(409, "This passage is already in your rehearsal")
    # Reference numbers are independent of turns. No backfill or transcript renumbering.
    if not await insert_once(db, HearingReference, id=body.request_id, session_id=row.id,
            organization_id=row.organization_id, number=len(existing) + 1,
            payload=encode(value), request_fingerprint=fingerprint):
        raise HTTPException(409, "This passage could not be added. Reload the rehearsal.")
    row.updated_at = datetime.now(timezone.utc)
    return output(await db.scalar(scoped(row).where(HearingReference.id == body.request_id))), True
