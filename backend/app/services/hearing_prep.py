"""Private scripted practice. No automatic retrieval, speech, model or publication."""
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import select

from app.models.audit import AuditLog
from app.models.case import Case
from app.models.hearing_prep import HearingSession, HearingTurn
from app.models.matter import CaseShare
from app.services import hearing_references, hearing_followups
from app.services.case_access import require_case_access, grant_from_case
from app.services.drafting_studio import decode, digest, encode, insert_once, lock_actor


def questions(body):
    if body.mode == "bench":
        return [
            f"Counsel for {body.representing}, what precise order are you asking for today, and why now?",
            f"Your stated issue is “{body.issue}”. What test should we apply, and which part is disputed?",
            "Take us to the strongest fact in the record. Where can we find it, and what does it establish?",
            "Which authority is least helpful to your position? Explain the difference that matters here.",
            f"You seek “{body.relief}”. If we decline that relief in full, what narrower order could we make?",
        ]
    return [
        f"You represent {body.representing}. Which premise of your opening would I challenge first?",
        f"On “{body.issue}”, what is the strongest competing reading of the facts? Why should yours prevail?",
        "I dispute your account of the record. Identify a passage that supports it and address the most difficult contrary passage.",
        "Suppose I rely on the authority most favourable to my side. Name it and explain how you would respond.",
        f"I say “{body.relief}” goes too far. What safeguards or limits would answer that objection?",
    ]


INTERRUPTIONS = {
    "bench": (
        "Counsel, pause there. What would change if we waited until the next hearing?",
        "Which single element of that test decides the issue here?",
        "Please identify the exact page or paragraph. What words should we look at?",
        "Is that distinction part of the holding, or are you drawing an inference?",
        "Give us the operative words of the narrower order in one sentence.",
    ),
    "opposing": (
        "You are assuming a point I dispute. What establishes that premise?",
        "What fact would have to be different for my reading to prevail?",
        "Read the surrounding passage. Does it qualify the words you rely on?",
        "Which precise part of that authority do you say does not apply here?",
        "How would your proposed safeguard work if the parties disagree?",
    ),
}


def interruption(setup, index):
    prompts = INTERRUPTIONS[setup["mode"]]
    return prompts[index] if index < len(prompts) else None


def audit(db, actor, event, session_id):
    db.add(AuditLog(user_id=actor.id, action="hearing_prep." + event, resource_type="hearing_session",
                    resource_id=str(session_id), meta={"organization_id": str(actor.organization_id)}))


def conflict():
    raise HTTPException(409, "This rehearsal or request has changed. Reload the saved transcript before continuing.")


async def access(db, actor, case_id, *, write=False):
    # Same lock order as the other private matter tools. Keep the grant stable through commit.
    await lock_actor(db, actor)
    await db.execute(select(Case.id).where(Case.id == case_id).with_for_update())
    await db.execute(select(CaseShare.id).where(CaseShare.case_id == case_id,
                     CaseShare.grantee_user_id == actor.id).with_for_update())
    case = await require_case_access(db, actor.id, case_id, min_role="editor" if write else "viewer")
    grant = grant_from_case(case)
    if not grant or grant.folder_id:
        raise HTTPException(403, "Hearing Prep requires whole-matter access")


def scoped(actor, case_id):
    return select(HearingSession).where(HearingSession.case_id == case_id,
        HearingSession.organization_id == actor.organization_id, HearingSession.author_id == actor.id)


async def session(db, actor, case_id, session_id, *, write=False):
    await access(db, actor, case_id, write=write)
    row = await db.scalar(scoped(actor, case_id).where(HearingSession.id == session_id).with_for_update())
    if row is None:
        raise HTTPException(404, "Rehearsal not found")
    return row


def summary(row, setup):
    return dict(id=row.id, case_id=row.case_id, version=row.version, title=setup["title"], mode=setup["mode"],
                created_at=row.created_at, updated_at=row.updated_at, total=len(setup["questions"]),
                completed=row.version - 1, finished=row.version > len(setup["questions"]))


async def listing(db, actor, case_id, offset, limit):
    await access(db, actor, case_id)
    rows = (await db.scalars(scoped(actor, case_id).order_by(HearingSession.updated_at.desc(), HearingSession.id)
                             .offset(offset).limit(limit + 1))).all()
    return {"items": [summary(r, decode(r.setup)) for r in rows[:limit]], "has_more": len(rows) > limit}


async def transcript(db, row):
    setup = decode(row.setup)
    result = summary(row, setup)
    prompts = setup.pop("questions")
    turns = (await db.scalars(select(HearingTurn).where(HearingTurn.session_id == row.id,
        HearingTurn.organization_id == row.organization_id).order_by(HearingTurn.number))).all()
    if [t.number for t in turns] != list(range(1, row.version)) or len(turns) > len(prompts):
        raise HTTPException(409, "Incomplete rehearsal history. Please contact support.")
    return {**result, **setup, "references": await hearing_references.retained(db, row),
            "followup": hearing_followups.output(await hearing_followups.current(db, row)),
            "next_question": prompts[len(turns)] if len(turns) < len(prompts) else None,
            "next_interruption": interruption(setup, len(turns)) if len(turns) < len(prompts) else None,
            "turns": [{"id": t.id, "number": t.number, "question": prompts[t.number - 1],
                       "created_at": t.created_at, "reference_ids": [], "interruption": None, "followup": None,
                       **decode(t.payload)} for t in turns]}


async def start(db, actor, case_id, body):
    await access(db, actor, case_id, write=True)
    value = body.model_dump(mode="json", exclude={"id"})
    fingerprint = digest({"case_id": str(case_id), "author_id": str(actor.id), **value})
    created = await insert_once(db, HearingSession, id=body.id, organization_id=actor.organization_id,
        author_id=actor.id, case_id=case_id, version=1, creation_fingerprint=fingerprint,
        setup=encode({**value, "engine": "scripted_v1", "questions": questions(body)}))
    row = await db.scalar(scoped(actor, case_id).where(HearingSession.id == body.id).with_for_update())
    if row is None or row.creation_fingerprint != fingerprint:
        conflict()
    if created:
        audit(db, actor, "started", row.id)
    return await transcript(db, row)


async def reply(db, actor, case_id, session_id, body):
    row = await session(db, actor, case_id, session_id, write=True)
    request = body.model_dump(mode="json")
    if body.followup_id is None:
        request.pop("followup_id")
    # Omit new defaults so saved typed requests from either earlier phase still replay.
    if body.origin == "typed":
        request.pop("origin")
        request.pop("reviewed_dictation")
    if body.interruption is None:
        request.pop("interruption")
    if not body.reference_ids:
        request.pop("reference_ids")  # Preserve retries of Phase 1 requests.
    fp = digest({"session_id": str(row.id), **request})
    prior = await db.scalar(select(HearingTurn).where(HearingTurn.session_id == row.id,
                            HearingTurn.organization_id == row.organization_id, HearingTurn.id == body.request_id))
    if prior:
        if prior.request_fingerprint != fp:
            conflict()
        return await transcript(db, row)
    setup = decode(row.setup)
    if body.version != row.version or row.version > len(setup["questions"]):
        conflict()
    if body.interruption is not None and body.interruption != interruption(setup, row.version - 1):
        raise HTTPException(409, "This interruption has changed. Refresh saved progress before continuing.")
    await hearing_references.check_ids(db, row, body.reference_ids)
    followup = await hearing_followups.consume(db, row, body.followup_id)
    if not await insert_once(db, HearingTurn, id=body.request_id, session_id=row.id,
        organization_id=row.organization_id, number=row.version, request_fingerprint=fp,
        payload=encode({"action": body.action, "answer": body.answer, "origin": body.origin,
                        "interruption": body.interruption, "followup": followup,
                        "reference_ids": [str(ref) for ref in body.reference_ids]})):
        conflict()
    row.version += 1
    row.updated_at = datetime.now(timezone.utc)
    audit(db, actor, "answered" if body.action == "answer" else "skipped", row.id)
    await db.flush()
    return await transcript(db, row)
