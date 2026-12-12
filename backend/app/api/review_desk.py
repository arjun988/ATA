"""Review Desk foundation: private sessions, questions and retained matter sources."""
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import func, select

from app.api.deps import CurrentUser, DbSession, enforce_rate_limit
from app.models.review_desk import ReviewRevision, ReviewSession, ReviewSource
from app.models.research import UploadedDocument
from app.schemas.review_desk import ReviewCreate, ReviewSave, ReviewSourceAttach
from app.services import review_desk as review


def no_store(response: Response):
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(prefix="/review-desk", tags=["review desk"],
    dependencies=[Depends(enforce_rate_limit), Depends(no_store)])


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
