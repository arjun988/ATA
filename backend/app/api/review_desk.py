"""Review Desk foundation: private sessions, questions and retained matter sources."""
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, File, Form, UploadFile
from starlette.concurrency import run_in_threadpool
from sqlalchemy import func, select

from app.api.deps import CurrentUser, DbSession, enforce_rate_limit
from app.models.review_desk import ReviewRevision, ReviewSession, ReviewSource
from app.models.research import UploadedDocument
from app.schemas.review_desk import ReviewCreate, ReviewSave, ReviewSourceAttach, CellSave, ReviewJobCreate, ReviewJobRetry, ReviewDecisionSave
from app.services import review_desk as review
from app.services import review_cells, review_uploads, review_jobs, review_generation, review_decisions
from app.schemas.review_evidence import EvidenceCreate, EvidenceSave, EvidenceScan
from app.services import review_evidence, review_evidence_checks
from app.schemas.review_desk import ExportScope, ExportRequest
from app.services import review_export
from typing import Literal


def no_store(response: Response):
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(prefix="/review-desk", tags=["review desk"],
    dependencies=[Depends(enforce_rate_limit), Depends(no_store)])


@router.post("/matters/{case_id}/reviews/{review_id}/export-preview")
async def export_preview(case_id: UUID, review_id: UUID, body: ExportScope, user: CurrentUser, db: DbSession):
    return await review_export.preview(db, user, case_id, review_id, body)


@router.post("/matters/{case_id}/reviews/{review_id}/export")
async def export_workbook(case_id: UUID, review_id: UUID, body: ExportRequest, user: CurrentUser, db: DbSession):
    data = await review_export.download(db, user, case_id, review_id, body)
    return Response(data, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
                 "Content-Disposition": f'attachment; filename="review-{review_id}-v{body.version}.xlsx"'})


@router.get("/matters/{case_id}/reviews/{review_id}/evidence")
async def evidence_list(case_id: UUID, review_id: UUID, user: CurrentUser, db: DbSession,
                        kind: Literal["statement", "event", "discrepancy", "gap"] | None = None,
                        state: Literal["candidate", "confirmed", "dismissed"] | None = None,
                        chronology: bool = False, offset: int = Query(0, ge=0), limit: int = Query(20, ge=1, le=30)):
    return await review_evidence.listing(db, user, case_id, review_id, kind, state, chronology, offset, limit)


@router.post("/matters/{case_id}/reviews/{review_id}/evidence", status_code=201)
async def create_evidence(case_id: UUID, review_id: UUID, body: EvidenceCreate, user: CurrentUser, db: DbSession):
    return await review_evidence.create(db, user, case_id, review_id, body)


@router.post("/matters/{case_id}/reviews/{review_id}/evidence-checks")
async def evidence_checks(case_id: UUID, review_id: UUID, body: EvidenceScan, user: CurrentUser, db: DbSession):
    return await review_evidence_checks.scan(db, user, case_id, review_id, body)


@router.get("/matters/{case_id}/reviews/{review_id}/evidence/{entry_id}")
async def evidence_detail(case_id: UUID, review_id: UUID, entry_id: UUID, user: CurrentUser, db: DbSession):
    return await review_evidence.detail(db, user, case_id, review_id, entry_id)


@router.put("/matters/{case_id}/reviews/{review_id}/evidence/{entry_id}")
async def save_evidence(case_id: UUID, review_id: UUID, entry_id: UUID, body: EvidenceSave, user: CurrentUser, db: DbSession):
    return await review_evidence.save(db, user, case_id, review_id, entry_id, body)


@router.get("/matters/{case_id}/reviews/{review_id}/evidence/{entry_id}/revisions")
async def evidence_history(case_id: UUID, review_id: UUID, entry_id: UUID, user: CurrentUser, db: DbSession,
                           offset: int = Query(0, ge=0), limit: int = Query(10, ge=1, le=20)):
    return await review_evidence.history(db, user, case_id, review_id, entry_id, offset, limit)


@router.get("/generation/status")
async def generation_status(user: CurrentUser, db: DbSession):
    await review.lock_actor(db, user)
    return review_generation.status()


@router.post("/matters/{case_id}/reviews/{review_id}/runs/{job_id}/items/{item_id}/decisions", status_code=201)
async def save_decision(case_id: UUID, review_id: UUID, job_id: UUID, item_id: UUID,
                        body: ReviewDecisionSave, user: CurrentUser, db: DbSession):
    return await review_decisions.save(db, user, case_id, review_id, job_id, item_id, body)


@router.get("/matters/{case_id}/reviews/{review_id}/runs/{job_id}/items/{item_id}/decisions")
async def decision_history(case_id: UUID, review_id: UUID, job_id: UUID, item_id: UUID,
                           user: CurrentUser, db: DbSession, offset: int = Query(0, ge=0), limit: int = Query(10, ge=1, le=20)):
    return await review_decisions.history(db, user, case_id, review_id, job_id, item_id, offset, limit)


@router.post("/matters/{case_id}/reviews/{review_id}/runs", status_code=201)
async def create_run(case_id: UUID, review_id: UUID, body: ReviewJobCreate, user: CurrentUser, db: DbSession):
    return await review_jobs.create(db, user, case_id, review_id, body)


@router.get("/matters/{case_id}/reviews/{review_id}/runs")
async def list_runs(case_id: UUID, review_id: UUID, user: CurrentUser, db: DbSession,
                    offset: int = Query(0, ge=0), limit: int = Query(20, ge=1, le=20)):
    return await review_jobs.listing(db, user, case_id, review_id, offset, limit)


@router.get("/matters/{case_id}/reviews/{review_id}/runs/{job_id}")
async def run_detail(case_id: UUID, review_id: UUID, job_id: UUID, user: CurrentUser, db: DbSession,
                     offset: int = Query(0, ge=0), limit: int = Query(10, ge=1, le=10)):
    return await review_jobs.detail(db, user, case_id, review_id, job_id, offset, limit)


@router.post("/matters/{case_id}/reviews/{review_id}/runs/{job_id}/cancel")
async def cancel_run(case_id: UUID, review_id: UUID, job_id: UUID, user: CurrentUser, db: DbSession):
    return await review_jobs.cancel(db, user, case_id, review_id, job_id)


@router.post("/matters/{case_id}/reviews/{review_id}/runs/{job_id}/retry", status_code=201)
async def retry_run(case_id: UUID, review_id: UUID, job_id: UUID, body: ReviewJobRetry, user: CurrentUser, db: DbSession):
    return await review_jobs.retry(db, user, case_id, review_id, job_id, body)


@router.get("/preparation/status")
async def preparation_status(user: CurrentUser, db: DbSession):
    await review.lock_actor(db, user)
    return await run_in_threadpool(review_uploads.readiness)


@router.post("/matters/{case_id}/uploads", status_code=201)
async def prepare_upload(case_id: UUID, user: CurrentUser, db: DbSession, file: UploadFile = File(...),
                         upload_id: UUID = Form(...), ocr: str = Form("none"), language: str = Form("eng"),
                         acknowledge_matter_sharing: bool = Form(False)):
    try:
        return await review_uploads.upload(db, user, case_id, upload_id, file, ocr, language, acknowledge_matter_sharing)
    finally:
        await file.close()


@router.get("/matters/{case_id}/reviews/{review_id}/grid")
async def answer_grid(case_id: UUID, review_id: UUID, user: CurrentUser, db: DbSession,
                      revision: int | None = Query(None, ge=1), offset: int = Query(0, ge=0), limit: int = Query(5, ge=1, le=10)):
    return await review_cells.grid(db, user, case_id, review_id, revision, offset, limit)


@router.put("/matters/{case_id}/reviews/{review_id}/cells/{source_id}/{question_id}")
async def save_cell(case_id: UUID, review_id: UUID, source_id: UUID, question_id: UUID,
                    body: CellSave, user: CurrentUser, db: DbSession):
    return await review_cells.save(db, user, case_id, review_id, source_id, question_id, body)


@router.get("/matters/{case_id}/sources")
async def source_candidates(case_id: UUID, user: CurrentUser, db: DbSession,
                            offset: int = Query(0, ge=0), limit: int = Query(30, ge=1, le=50)):
    await review.matter_access(db, user, case_id, write=True)
    rows = (await db.scalars(review.source_query(user, case_id)
        .order_by(UploadedDocument.created_at.desc(), UploadedDocument.id).offset(offset).limit(limit + 1))).all()
    return {"items": [{"id": d.id, "filename": d.filename, "content_type": d.content_type,
        "version": d.version, "created_at": d.created_at} for d in rows[:limit]], "has_more": len(rows) > limit}


@router.post("/matters/{case_id}/sources/{source_id}/preview")
async def preview_source(case_id: UUID, source_id: UUID, user: CurrentUser, db: DbSession):
    return await review.preview(db, user, case_id, source_id)


@router.get("/matters/{case_id}/reviews")
async def list_reviews(case_id: UUID, user: CurrentUser, db: DbSession, include_archived: bool = False,
                       offset: int = Query(0, ge=0), limit: int = Query(30, ge=1, le=50)):
    await review.matter_access(db, user, case_id)
    filters = [ReviewSession.case_id == case_id, ReviewSession.organization_id == user.organization_id,
        ReviewSession.author_id == user.id]
    if not include_archived:
        filters.append(ReviewSession.archived.is_(False))
    total = await db.scalar(select(func.count()).select_from(ReviewSession).where(*filters))
    rows = (await db.scalars(select(ReviewSession).where(*filters)
        .order_by(ReviewSession.created_at.desc(), ReviewSession.id).offset(offset).limit(limit))).all()
    return {"items": [await review.session_out(db, row, summary=True) for row in rows], "total": total}


@router.post("/matters/{case_id}/reviews", status_code=201)
async def create_review(case_id: UUID, body: ReviewCreate, user: CurrentUser, db: DbSession):
    return await review.create(db, user, case_id, body)


@router.get("/matters/{case_id}/reviews/{review_id}")
async def get_review(case_id: UUID, review_id: UUID, user: CurrentUser, db: DbSession):
    row = await review.session(db, user, case_id, review_id)
    review.audit(db, user, "read", row.id)
    return await review.session_out(db, row)


@router.put("/matters/{case_id}/reviews/{review_id}")
async def save_review(case_id: UUID, review_id: UUID, body: ReviewSave, user: CurrentUser, db: DbSession):
    return await review.save(db, user, case_id, review_id, body)


@router.get("/matters/{case_id}/reviews/{review_id}/revisions")
async def history(case_id: UUID, review_id: UUID, user: CurrentUser, db: DbSession,
                  offset: int = Query(0, ge=0), limit: int = Query(30, ge=1, le=50)):
    row = await review.session(db, user, case_id, review_id)
    rows = (await db.scalars(select(ReviewRevision).where(ReviewRevision.session_id == row.id,
        ReviewRevision.organization_id == user.organization_id)
        .order_by(ReviewRevision.number.desc()).offset(offset).limit(limit + 1))).all()
    return {"items": [{"revision": r.number, "created_at": r.created_at} for r in rows[:limit]], "has_more": len(rows) > limit}


@router.get("/matters/{case_id}/reviews/{review_id}/revisions/{number}")
async def get_revision(case_id: UUID, review_id: UUID, number: int, user: CurrentUser, db: DbSession):
    row = await review.session(db, user, case_id, review_id)
    result = await review.session_out(db, row, number=number)
    review.audit(db, user, "revision_read", row.id)
    return result


@router.post("/matters/{case_id}/reviews/{review_id}/sources", status_code=201)
async def attach_source(case_id: UUID, review_id: UUID, body: ReviewSourceAttach, user: CurrentUser, db: DbSession):
    return await review.attach(db, user, case_id, review_id, body)


@router.get("/matters/{case_id}/reviews/{review_id}/sources/{source_id}")
async def get_source(case_id: UUID, review_id: UUID, source_id: UUID, user: CurrentUser, db: DbSession):
    return await review.retained_source(db, user, case_id, review_id, source_id)


@router.get("/matters/{case_id}/reviews/{review_id}/sources")
async def list_retained_sources(case_id: UUID, review_id: UUID, user: CurrentUser, db: DbSession,
                                offset: int = Query(0, ge=0), limit: int = Query(20, ge=1, le=30)):
    row = await review.session(db, user, case_id, review_id)
    rows = (await db.scalars(select(ReviewSource).where(ReviewSource.session_id == row.id,
        ReviewSource.organization_id == user.organization_id)
        .order_by(ReviewSource.created_at, ReviewSource.id).offset(offset).limit(limit + 1))).all()
    items = []
    for source in rows[:limit]:
        snapshot = review.decode(source.payload)
        items.append({"id": source.id, "filename": snapshot["filename"],
            "source_document_id": source.source_document_id, "source_version": snapshot["source_version"],
            "character_count": source.character_count, "created_at": source.created_at})
    return {"items": items, "has_more": len(rows) > limit}
