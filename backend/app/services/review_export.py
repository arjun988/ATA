"""Private, current-revision working copies. No storage, sharing or provider calls."""
import asyncio
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from app.models.review_desk import ReviewSource
from app.models.user import User
from app.services import review_cells, review_evidence, review_jobs, review_workbook
from app.services import review_desk as review

_render_slots = asyncio.Semaphore(2)


async def snapshot(db, actor, case_id, review_id, body):
    row = await review.session(db, actor, case_id, review_id)
    review.check_version(row, body.version)
    saved = review.decode((await review.revision(db, row, row.version)).payload)
    grid = await review_cells.grid(db, actor, case_id, review_id, row.version, 0, review.MAX_SOURCES) if body.grid else None
    entries = await review_evidence.current_entries(db, row) if body.chronology else []
    confirmed = [e for e in entries if e["content"]["status"] == "confirmed"]
    run = None
    if body.generated_run_id:
        run = await review_jobs.detail(db, actor, case_id, review_id, body.generated_run_id, 0, 100)
        if run["mode"] != "generated" or run["state"] in review_jobs.ACTIVE or run["has_more"]:
            raise HTTPException(409, "Select a finished generated run and preview again")

    # Manual saves always advance the review revision. Evidence and decisions have
    # independent immutable revisions, including changes to linked records.
    token = review.digest({
        "review": str(row.id), "version": row.version, "grid": body.grid, "chronology": body.chronology,
        "entries": [(str(e["id"]), e["revision"]) for e in entries],
        "run": [str(run["id"]), run["state"], [
            (str(i["id"]), i["state"], str((i["decision"] or {}).get("id"))) for i in run["items"]
        ]] if run else None,
    })
    if getattr(body, "token", token) != token:
        raise HTTPException(409, "The export selection or saved records changed. Preview again.")
    return dict(token=token, review_id=str(row.id), version=row.version, title=saved["content"]["title"],
                grid=grid, evidence=confirmed if body.chronology else None, run=run)


async def prepare(db, actor, case_id, review_id, body):
    data = await snapshot(db, actor, case_id, review_id, body)
    grid, entries, run = data["grid"], data["evidence"] or [], data["run"]
    ids = {s["id"] for s in grid["sources"]} if grid else set()
    ids.update(UUID(s["id"]) for e in entries for s in e["source_refs"])
    if run:
        ids.update(i["source_id"] for i in run["items"])
    sources = {}
    if ids:
        records = await db.scalars(select(ReviewSource).where(ReviewSource.session_id == review_id,
            ReviewSource.organization_id == actor.organization_id, ReviewSource.id.in_(ids)).order_by(ReviewSource.id))
        for record in records:
            src = review.decode(record.payload)
            sources[str(record.id)] = dict(filename=src["filename"], version=src["source_version"],
                fingerprint=review.digest(src), pages=src.get("page_locations_available", False),
                gaps=(src.get("extraction") or {}).get("needs_review_pages", []))
        if len(sources) != len(ids):
            review.missing()
    cells = grid["cells"] if grid else []
    items = run["items"] if run else []
    data["sources"] = sources
    data["counts"] = dict(documents=len(ids), manual=sum(c["status"] != "unanswered" for c in cells),
        unanswered=(len(grid["sources"]) * len(grid["questions"]) if grid else 0)
                   - sum(c["status"] != "unanswered" for c in cells),
        confirmed=len(entries), events=sum(e["content"]["kind"] == "event" for e in entries),
        generated_pairs=len(items), decisions=sum(bool(i["decision"]) for i in items),
        changed_questions=sum(c["stale"] for c in cells) + sum(bool(i["question_changed"]) for i in items),
        changed_links=sum(e["linked_changed"] for e in entries),
        incomplete_pairs=sum((i["result"] or {}).get("status") != "answered" for i in items),
        pages_to_check=sum(len(s["gaps"]) for s in sources.values()),
        unpaged=sum(not s["pages"] for s in sources.values()))
    return data


async def preview(db, actor, case_id, review_id, body):
    data = await prepare(db, actor, case_id, review_id, body)
    return {"token": data["token"], **data["counts"]}


async def download(db, actor, case_id, review_id, body):
    actor_id = actor.id
    async with _render_slots:
        data = await prepare(db, actor, case_id, review_id, body)
        # Release organization and matter locks during CPU-intensive rendering.
        await db.commit()
        db.expire_all()
        content = await run_in_threadpool(review_workbook.render, data)
        fresh = await db.get(User, actor_id)
        if fresh is None:
            review.missing()
        await snapshot(db, fresh, case_id, review_id, body)
        review.audit(db, fresh, "working_copy_exported", review_id)
        await db.commit()
        return content
