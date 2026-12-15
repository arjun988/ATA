"""One optional source-backed follow-up per open rehearsal turn."""
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import select

from app.models.hearing_prep import HearingFollowup, HearingReference, HearingTurn
from app.models.user import User
from app.schemas.hearing_prep import FollowupScope
from app.services import hearing_questions as questions, hearing_references
from app.services.drafting_studio import decode, digest, encode, insert_once

ACTIVE = ("pending", "ready", "failed")


def stale():
    raise HTTPException(409, "This rehearsal or follow-up changed. Refresh saved progress.")


def scoped(row):
    return select(HearingFollowup).where(HearingFollowup.organization_id == row.organization_id,
        HearingFollowup.session_id == row.id, HearingFollowup.number == row.version)


async def current(db, row):
    return await db.scalar(scoped(row).where(HearingFollowup.state.in_(ACTIVE)).with_for_update())


def expired(job):
    return job.created_at + timedelta(seconds=90) <= datetime.now(timezone.utc)


def output(job):
    if job is None:
        return None
    data = decode(job.payload)
    state = "failed" if job.state == "pending" and expired(job) else job.state
    return {"id": job.id, "state": state, "mode": data["scope"]["mode"], "model": data["model"],
            "labels": data["labels"], "challenge": data.get("challenge"),
            "error": ("The challenge expired. Dismiss it to continue." if state == "failed" and job.state == "pending"
                      else data.get("error"))}


async def preview(db, row, body):
    setup = decode(row.setup)
    if row.version != body.version or row.version > len(setup["questions"]):
        stale()
    items = []
    if body.reference_ids:
        refs = await db.scalars(hearing_references.scoped(row).where(
            HearingReference.id.in_(body.reference_ids)))
        by_id = {r.id: r for r in refs}
        for ref_id in body.reference_ids:
            ref = by_id.get(ref_id)
            if not ref:
                raise HTTPException(422, "Select only passages from this rehearsal")
            value = decode(ref.payload)
            items.append(dict(label=f"R{ref.number}", kind=value["kind"], stance=value["stance"],
                              origin=value["source"]["origin"], text=value["quote"]))
    if body.turn_ids:
        turns = await db.scalars(select(HearingTurn).where(HearingTurn.organization_id == row.organization_id,
            HearingTurn.session_id == row.id, HearingTurn.id.in_(body.turn_ids), HearingTurn.number < row.version))
        by_id = {t.id: t for t in turns}
        for turn_id in body.turn_ids:
            turn = by_id.get(turn_id)
            answer = decode(turn.payload)["answer"] if turn else ""
            if not turn or not answer.strip():
                raise HTTPException(422, "Select only answered questions from this rehearsal")
            items.append(dict(label=f"A{turn.number}", kind="answer", stance="context",
                              origin="previous_answer", text=answer))
    context = {"role": setup["mode"], "question": setup["questions"][row.version - 1], "items": items}
    model, key = questions.configuration() if body.mode == "model" else ("", "")
    token = digest({"session": str(row.id), "version": row.version, "mode": body.mode, "model": model,
                    "references": list(map(str, body.reference_ids)), "turns": list(map(str, body.turn_ids)),
                    "context": context})
    return {"token": token, "context": context, "model": model, "available": body.mode == "local" or bool(key)}


async def create(db, actor, row, body):
    from app.services.hearing_prep import audit
    fp = digest({"session": str(row.id), **body.model_dump(mode="json")})
    previous = await db.scalar(scoped(row).where(HearingFollowup.id == body.request_id))
    if previous:
        if previous.request_fingerprint != fp or previous.state not in ACTIVE:
            stale()
        return previous, False
    if await current(db, row) is not None:
        stale()
    if not body.acknowledge_scope or (body.mode == "model" and not body.acknowledge_provider):
        raise HTTPException(422, "Review the input and confirm the selected processing mode")
    checked = await preview(db, row, body)
    if checked["model"] != body.model or checked["token"] != body.token or not checked["available"]:
        raise HTTPException(409, "Scope or model availability changed. Preview again.")
    scope = body.model_dump(mode="json", include=set(FollowupScope.model_fields))
    context = checked["context"]
    data = dict(scope=scope, token=body.token, model=body.model, labels=[i["label"] for i in context["items"]],
                provider_consent=body.acknowledge_provider and body.mode == "model")
    if body.mode == "local":
        data["challenge"] = questions.render(context, questions.local(context))
    state = "ready" if body.mode == "local" else "pending"
    if not await insert_once(db, HearingFollowup, id=body.request_id, session_id=row.id,
            organization_id=row.organization_id, number=row.version, state=state,
            request_fingerprint=fp, payload=encode(data)):
        stale()
    audit(db, actor, "followup_requested", row.id)
    return await current(db, row), True


async def consume(db, row, requested_id):
    job = await current(db, row)
    if not job and not requested_id:
        return None
    if not job or job.state != "ready" or job.id != requested_id:
        stale()
    value = output(job)
    value["id"] = str(job.id)
    job.state = "used"
    return value


async def dismiss(db, actor, row, job_id):
    from app.services.hearing_prep import audit
    job = await db.scalar(scoped(row).where(HearingFollowup.id == job_id).with_for_update())
    if not job or job.state == "used":
        stale()
    if job.state != "dismissed":
        job.state = "dismissed"
        audit(db, actor, "followup_dismissed", row.id)


async def run_model(factory, actor_id, case_id, session_id, job_id):
    """Reauthorize on each side of provider I/O. No auto-retry after a crash or cancellation."""
    from app.services import hearing_prep as prep

    async def check(db):
        actor = await db.get(User, actor_id)
        if actor is None:
            return None
        row = await prep.session(db, actor, case_id, session_id, write=True)
        job = await current(db, row)
        if not job or job.id != job_id or job.state != "pending" or expired(job):
            return None
        data = decode(job.payload)
        scope = FollowupScope.model_validate(data["scope"])
        selected = await preview(db, row, scope)
        model, key = questions.configuration()
        if (not data["provider_consent"] or scope.mode != "model" or not key or model != data["model"]
                or selected["token"] != data["token"]):
            job.state = "failed"
            job.payload = encode({**data, "error": "Scope or model changed. Dismiss and preview again."})
            return None
        return actor, job, data, selected["context"], key

    try:
        async with factory.begin() as db:
            checked = await check(db)
            if not checked:
                return
            _, _, data, context, key = checked
        try:
            challenge = await questions.generate(context, data["model"], key)
        except Exception:
            # Never persist or echo provider messages, unvalidated model text or errors.
            challenge = None
        async with factory.begin() as db:
            checked = await check(db)
            if not checked:
                return
            actor, job, data, _, _ = checked
            if challenge is None:
                job.state = "failed"
                data["error"] = "No usable, source-matched challenge returned. Dismiss to continue or try local practice."
            else:
                job.state = "ready"
                data["challenge"] = challenge
            job.payload = encode(data)
            prep.audit(db, actor, "followup_" + job.state, session_id)
    except HTTPException:
        # Access or source no longer available. Do not publish the response.
        return
