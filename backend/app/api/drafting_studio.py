"""Drafting Studio phase 1: manual templates, private drafts, immutable revisions."""
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, select
from starlette.concurrency import run_in_threadpool

from app.api.deps import CurrentUser, DbSession, enforce_rate_limit
from app.models.drafting_studio import StudioDraft, StudioDraftRevision, StudioTemplate, StudioTemplateRevision
from app.schemas.drafting_studio import DraftCreate, DraftSave, DraftExport, TemplateArchive, TemplateCreate, TemplatePublish, TemplateSave
from app.services import drafting_studio as studio
from app.services import studio_assistance
from app.schemas.drafting_studio import DraftReview, DraftSuggest


def no_store(response: Response):
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(prefix="/studio", tags=["drafting studio"], dependencies=[Depends(enforce_rate_limit), Depends(no_store)])


@router.get("/assistance/status")
async def assistance_status(user: CurrentUser, db: DbSession):
    await studio.lock_actor(db, user)
    return {"generation_available": studio_assistance.available(), "local_review_available": True}


@router.post("/matters/{case_id}/drafts/{draft_id}/review")
async def review_draft(case_id: UUID, draft_id: UUID, body: DraftReview, user: CurrentUser, db: DbSession):
    return await studio_assistance.review(db, user, case_id, draft_id, body)


@router.post("/matters/{case_id}/drafts/{draft_id}/suggest")
async def suggest_draft(case_id: UUID, draft_id: UUID, body: DraftSuggest, user: CurrentUser, db: DbSession):
    return await studio_assistance.suggest(db, user, case_id, draft_id, body)


@router.get("/templates")
async def list_templates(user: CurrentUser, db: DbSession, include_archived: bool = False,
                         offset: int = Query(0, ge=0), limit: int = Query(30, ge=1, le=50)):
    await studio.lock_actor(db, user)
    filters = [StudioTemplate.organization_id == user.organization_id]
    if not studio.admin(user):
        filters.extend([StudioTemplate.archived.is_(False), StudioTemplate.published_number.is_not(None)])
    elif not include_archived:
        filters.append(StudioTemplate.archived.is_(False))
    total = await db.scalar(select(func.count()).select_from(StudioTemplate).where(*filters))
    rows = (await db.scalars(select(StudioTemplate).where(*filters)
        .order_by(StudioTemplate.created_at.desc(), StudioTemplate.id).offset(offset).limit(limit))).all()
    return {"items": [await studio.template_out(db, user, row, content=False) for row in rows],
        "total": total, "can_manage": studio.admin(user)}


@router.post("/templates", status_code=201)
async def create_template(body: TemplateCreate, user: CurrentUser, db: DbSession):
    return await studio.create_template(db, user, body)


@router.get("/templates/{template_id}")
async def get_template(template_id: UUID, user: CurrentUser, db: DbSession):
    row = await studio.template(db, user, template_id)
    studio.audit(db, user, "template_read", row.id)
    return await studio.template_out(db, user, row)


@router.put("/templates/{template_id}")
async def save_template(template_id: UUID, body: TemplateSave, user: CurrentUser, db: DbSession):
    return await studio.save_template(db, user, template_id, body)


@router.post("/templates/{template_id}/publish")
async def publish_template(template_id: UUID, body: TemplatePublish, user: CurrentUser, db: DbSession):
    row = await studio.template(db, user, template_id, manage=True)
    if not body.acknowledge_organization_sharing:
        raise HTTPException(422, "Confirm this template may be shared with your organization")
    if row.archived or body.revision != row.current_number:
        raise HTTPException(409, "Review the current active template revision before publishing")
    if row.published_number == body.revision:
        return await studio.template_out(db, user, row)
    studio.check_version(row, body.version)
    await studio.template_revision(db, row, body.revision)
    row.published_number = body.revision
    row.version += 1
    await db.flush()
    studio.audit(db, user, "template_published", row.id)
    return await studio.template_out(db, user, row)


@router.post("/templates/{template_id}/archive")
async def archive_template(template_id: UUID, body: TemplateArchive, user: CurrentUser, db: DbSession):
    row = await studio.template(db, user, template_id, manage=True)
    if row.archived != body.archived:
        studio.check_version(row, body.version)
        row.archived = body.archived
        row.version += 1
        await db.flush()
        studio.audit(db, user, "template_archived" if body.archived else "template_restored", row.id)
    return await studio.template_out(db, user, row)


@router.get("/templates/{template_id}/revisions")
async def template_history(template_id: UUID, user: CurrentUser, db: DbSession,
                           offset: int = Query(0, ge=0), limit: int = Query(30, ge=1, le=50)):
    row = await studio.template(db, user, template_id, manage=True)
    query = select(StudioTemplateRevision).where(StudioTemplateRevision.template_id == row.id,
        StudioTemplateRevision.organization_id == user.organization_id)
    rows = (await db.scalars(query.order_by(StudioTemplateRevision.number.desc()).offset(offset).limit(limit + 1))).all()
    return {"items": [{"revision": r.number, "created_at": r.created_at, "author_id": r.author_id} for r in rows[:limit]], "has_more": len(rows) > limit}


@router.get("/templates/{template_id}/revisions/{number}")
async def get_template_revision(template_id: UUID, number: int, user: CurrentUser, db: DbSession):
    row = await studio.template(db, user, template_id, manage=True)
    rev = await studio.template_revision(db, row, number)
    studio.audit(db, user, "template_revision_read", row.id)
    return {"revision": rev.number, "created_at": rev.created_at, "content": studio.decode(rev.payload)}


@router.get("/matters/{case_id}/drafts")
async def list_drafts(case_id: UUID, user: CurrentUser, db: DbSession, include_archived: bool = False,
                      offset: int = Query(0, ge=0), limit: int = Query(30, ge=1, le=50)):
    await studio.matter_access(db, user, case_id)
    filters = [StudioDraft.case_id == case_id, StudioDraft.organization_id == user.organization_id, StudioDraft.author_id == user.id]
    if not include_archived:
        filters.append(StudioDraft.archived.is_(False))
    total = await db.scalar(select(func.count()).select_from(StudioDraft).where(*filters))
    rows = (await db.scalars(select(StudioDraft).where(*filters)
        .order_by(StudioDraft.created_at.desc(), StudioDraft.id).offset(offset).limit(limit))).all()
    return {"items": [await studio.draft_out(db, row, content=False) for row in rows], "total": total}


@router.post("/matters/{case_id}/drafts", status_code=201)
async def create_draft(case_id: UUID, body: DraftCreate, user: CurrentUser, db: DbSession):
    return await studio.create_draft(db, user, case_id, body)


@router.get("/matters/{case_id}/drafts/{draft_id}")
async def get_draft(case_id: UUID, draft_id: UUID, user: CurrentUser, db: DbSession):
    row = await studio.draft(db, user, case_id, draft_id)
    studio.audit(db, user, "draft_read", row.id)
    return await studio.draft_out(db, row)


@router.put("/matters/{case_id}/drafts/{draft_id}")
async def save_draft(case_id: UUID, draft_id: UUID, body: DraftSave, user: CurrentUser, db: DbSession):
    return await studio.save_draft(db, user, case_id, draft_id, body)


@router.get("/matters/{case_id}/drafts/{draft_id}/revisions")
async def draft_history(case_id: UUID, draft_id: UUID, user: CurrentUser, db: DbSession,
                        offset: int = Query(0, ge=0), limit: int = Query(30, ge=1, le=50)):
    row = await studio.draft(db, user, case_id, draft_id)
    rows = (await db.scalars(select(StudioDraftRevision).where(StudioDraftRevision.draft_id == row.id,
        StudioDraftRevision.organization_id == user.organization_id).order_by(StudioDraftRevision.number.desc())
        .offset(offset).limit(limit + 1))).all()
    return {"items": [{"revision": r.number, "created_at": r.created_at} for r in rows[:limit]], "has_more": len(rows) > limit}


@router.get("/matters/{case_id}/drafts/{draft_id}/revisions/{number}")
async def get_draft_revision(case_id: UUID, draft_id: UUID, number: int, user: CurrentUser, db: DbSession):
    row = await studio.draft(db, user, case_id, draft_id)
    await studio.draft_revision(db, row, number)
    studio.audit(db, user, "draft_revision_read", row.id)
    return await studio.draft_out(db, row, number=number)


@router.post("/matters/{case_id}/drafts/{draft_id}/working-copy")
async def export_working_copy(case_id: UUID, draft_id: UUID, body: DraftExport, user: CurrentUser, db: DbSession):
    """Author-only saved snapshot download; not an approved outbound work product."""
    row = await studio.draft(db, user, case_id, draft_id)
    studio.check_version(row, body.version)
    if not body.acknowledge_review:
        raise HTTPException(422, "Review the saved revision and acknowledge that this is an unapproved working copy")
    revision = await studio.draft_revision(db, row, row.version)
    snapshot = studio.decode(revision.payload)
    content = snapshot["content"]
    meta = ["PRIVATE WORKING COPY — not approved for filing or sending. Citations have not been verified.",
        f"Draft {row.id} · saved revision {revision.number}", f"Saved: {revision.created_at.isoformat()}"]
    if snapshot["template"]:
        origin = snapshot["template"]
        meta.append(f"Template: {origin['content']['name']} · revision {origin['revision']}")
    if body.format == "docx":
        if content["body_markdown"].count("\n") > 5000:
            raise HTTPException(422, "This draft has too many paragraphs for Word export. Download Markdown instead.")
        from app.services.export_docs import build_docx_bytes
        try:
            data = await run_in_threadpool(build_docx_bytes, title=content["title"],
                body_markdown=content["body_markdown"], citations=[], meta_lines=meta)
        except ValueError as exc:
            raise HTTPException(422, "Some characters cannot be represented in Word. Download Markdown or revise the text.") from exc
        media, extension = "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"
    else:
        data = (f"# {content['title']}\n\n" + "\n".join(meta) + "\n\n" + content["body_markdown"]).encode("utf-8")
        media, extension = "text/markdown; charset=utf-8", "md"
    studio.audit(db, user, "working_copy_downloaded", row.id)
    return Response(content=data, media_type=media, headers={"Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": f'attachment; filename="ata-working-copy-{row.id}-v{revision.number}.{extension}"'})
