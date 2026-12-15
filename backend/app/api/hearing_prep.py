"""Author-private hearing practice within a single matter."""
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Response
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.api.deps import CurrentUser, DbSession, enforce_rate_limit
from app.schemas.hearing_prep import HearingStart, HearingReply, FollowupCreate, FollowupScope
from app.services import hearing_followups as followups
from app.schemas.hearing_prep import HearingSource, HearingSourceSearch, HearingReferenceCreate
from app.services import hearing_references as references
from app.services import hearing_prep as prep
from app.services import hearing_debrief


def no_store(response: Response):
    response.headers["Cache-Control"] = "private, no-store"


router = APIRouter(prefix="/hearing-prep/matters/{case_id}/sessions", tags=["hearing prep"],
                   dependencies=[Depends(enforce_rate_limit), Depends(no_store)])


@router.get("")
async def list_sessions(case_id: UUID, user: CurrentUser, db: DbSession,
                        offset: int = Query(0, ge=0), limit: int = Query(12, ge=1, le=30)):
    return await prep.listing(db, user, case_id, offset, limit)


@router.post("", status_code=201)
async def start_session(case_id: UUID, body: HearingStart, user: CurrentUser, db: DbSession):
    return await prep.start(db, user, case_id, body)


@router.get("/{session_id}")
async def get_session(case_id: UUID, session_id: UUID, user: CurrentUser, db: DbSession):
    row = await prep.session(db, user, case_id, session_id)
    prep.audit(db, user, "read", row.id)
    return await prep.transcript(db, row)


@router.get("/{session_id}/debrief")
async def debrief(case_id: UUID, session_id: UUID, user: CurrentUser, db: DbSession):
    row = await prep.session(db, user, case_id, session_id)
    result = hearing_debrief.build(await prep.transcript(db, row))
    prep.audit(db, user, "debrief_read", row.id)
    return result


@router.post("/{session_id}/turns", status_code=201)
async def add_turn(case_id: UUID, session_id: UUID, body: HearingReply, user: CurrentUser, db: DbSession):
    return await prep.reply(db, user, case_id, session_id, body)


@router.post("/{session_id}/followups/preview")
async def followup_preview(case_id: UUID, session_id: UUID, body: FollowupScope, user: CurrentUser, db: DbSession):
    row = await prep.session(db, user, case_id, session_id, write=True)
    return await followups.preview(db, row, body)


@router.post("/{session_id}/followups", status_code=201)
async def create_followup(case_id: UUID, session_id: UUID, body: FollowupCreate, user: CurrentUser,
                          db: DbSession, background: BackgroundTasks):
    row = await prep.session(db, user, case_id, session_id, write=True)
    job, created = await followups.create(db, user, row, body)
    result = followups.output(job)
    if created and job.state == "pending":
        factory = async_sessionmaker(db.bind, expire_on_commit=False)
        actor_id = user.id
        await db.commit()
        background.add_task(followups.run_model, factory, actor_id, case_id, session_id, body.request_id)
    return result


@router.get("/{session_id}/followups/current")
async def active_followup(case_id: UUID, session_id: UUID, user: CurrentUser, db: DbSession):
    row = await prep.session(db, user, case_id, session_id, write=True)
    return {"version": row.version, "followup": followups.output(await followups.current(db, row))}


@router.post("/{session_id}/followups/{job_id}/dismiss")
async def dismiss_followup(case_id: UUID, session_id: UUID, job_id: UUID, user: CurrentUser, db: DbSession):
    row = await prep.session(db, user, case_id, session_id, write=True)
    await followups.dismiss(db, user, row, job_id)
    return {"dismissed": True}


@router.post("/{session_id}/sources/search")
async def source_search(case_id: UUID, session_id: UUID, body: HearingSourceSearch, user: CurrentUser, db: DbSession):
    row = await prep.session(db, user, case_id, session_id, write=True)
    return await references.search(db, user, row, body)


@router.post("/{session_id}/sources/preview")
async def source_preview(case_id: UUID, session_id: UUID, body: HearingSource, user: CurrentUser, db: DbSession):
    row = await prep.session(db, user, case_id, session_id, write=True)
    result = await references.preview(db, user, row, body)
    prep.audit(db, user, "passage_previewed", row.id)
    return result


@router.post("/{session_id}/references", status_code=201)
async def attach_reference(case_id: UUID, session_id: UUID, body: HearingReferenceCreate, user: CurrentUser, db: DbSession):
    row = await prep.session(db, user, case_id, session_id, write=True)
    result, created = await references.attach(db, user, row, body)
    if created:
        prep.audit(db, user, "passage_retained", row.id)
    return result
