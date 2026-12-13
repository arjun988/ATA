"""Author-private evidence and chronology; nothing is published to the matter timeline."""
from uuid import UUID
from fastapi import HTTPException
from sqlalchemy import select

from app.models.review_desk import ReviewSource
from app.models.review_evidence import ReviewEvidence, ReviewEvidenceRevision
from app.services import review_desk as review

MAX_ENTRIES = 300


def confirm_candidate(value, origin):
    candidate = origin.get("candidate")
    content = value["content"]
    if candidate and content["status"] == "confirmed" and content["detail"] == candidate["content"]["detail"] and not content["notes"]:
        raise HTTPException(422, "Add your own explanation or reviewer note before confirming a local candidate")


def output(entry, revision):
    return {"id": entry.id, "version": entry.version, "revision": revision.number,
        "review_version": revision.review_version, "created_at": entry.created_at,
        "saved_at": revision.created_at, **review.decode(revision.payload)}


async def current_entries(db, row):
    rows = (await db.execute(select(ReviewEvidence, ReviewEvidenceRevision).join(ReviewEvidenceRevision,
        (ReviewEvidenceRevision.entry_id == ReviewEvidence.id) & (ReviewEvidenceRevision.number == ReviewEvidence.version))
        .where(ReviewEvidence.session_id == row.id, ReviewEvidence.organization_id == row.organization_id)
        .order_by(ReviewEvidence.created_at, ReviewEvidence.id))).all()
    items = [output(entry, revision) for entry, revision in rows]
    versions = {str(i["id"]): i for i in items}
    for item in items:
        item["linked_changed"] = any(str(link["entry_id"]) not in versions or
            versions[str(link["entry_id"])]["version"] != link["revision"] or
            versions[str(link["entry_id"])]["content"]["status"] == "dismissed" for link in item["links"])
    return items


async def entry_for(db, row, entry_id):
    entry = await db.scalar(select(ReviewEvidence).where(ReviewEvidence.id == entry_id,
        ReviewEvidence.session_id == row.id, ReviewEvidence.organization_id == row.organization_id).with_for_update())
    if entry is None:
        review.missing()
    return entry


async def revision_for(db, entry, number):
    rev = await db.scalar(select(ReviewEvidenceRevision).where(ReviewEvidenceRevision.entry_id == entry.id,
        ReviewEvidenceRevision.organization_id == entry.organization_id, ReviewEvidenceRevision.number == number))
    if rev is None:
        review.missing()
    return rev


async def source_for(db, row, source_id):
    source = await db.scalar(select(ReviewSource).where(ReviewSource.id == source_id,
        ReviewSource.session_id == row.id, ReviewSource.organization_id == row.organization_id))
    if source is None:
        review.missing()
    return review.decode(source.payload)


async def validate_value(db, row, entry_id, body):
    review.check_version(row, body.version)
    if row.archived:
        raise HTTPException(409, "Restore this review before changing evidence records")
    if not body.acknowledge_review:
        raise HTTPException(422, "Review the record, source excerpts, dates and status before saving")
    saved = review.decode((await review.revision(db, row, row.version)).payload)
    citations, snapshots = [], {}
    related = list(dict.fromkeys([*body.source_ids, *(c.source_id for c in body.citations)]))
    if len(related) > 6:
        raise HTTPException(422, "Link at most six distinct documents per evidence record")
    source_refs = []
    for source_id in related:
        if str(source_id) not in saved["source_ids"]:
            review.missing()
        snapshot = await source_for(db, row, source_id)
        snapshots[source_id] = snapshot
        source_refs.append({"id": str(source_id), "filename": snapshot["filename"], "fingerprint": review.digest(snapshot)})
    for cite in body.citations:
        if str(cite.source_id) not in saved["source_ids"]:
            review.missing()
        if cite.source_id not in snapshots:
            snapshots[cite.source_id] = await source_for(db, row, cite.source_id)
        snapshot = snapshots[cite.source_id]
        if snapshot["extracted_text"][cite.start:cite.end] != cite.quote:
            raise HTTPException(422, "An excerpt does not match the retained source at its character offsets")
        citations.append({**cite.model_dump(mode="json"), "filename": snapshot["filename"],
            "source_fingerprint": review.digest(snapshot),
            "pages": [p["number"] for p in snapshot.get("pages", []) if p["start"] < cite.end and p["end"] > cite.start]})
    links = []
    for link in body.links:
        if link.entry_id == entry_id:
            raise HTTPException(422, "A record cannot reference itself")
        linked = await entry_for(db, row, link.entry_id)
        if linked.version != link.revision:
            raise HTTPException(409, "A linked evidence record changed. Refresh its reference and review again.")
        content = review.decode((await revision_for(db, linked, linked.version)).payload)["content"]
        if body.content.status == "confirmed" and content["status"] == "dismissed":
            raise HTTPException(409, "Review or remove the dismissed linked record before confirming")
        links.append({**link.model_dump(mode="json"), "title": content["title"], "kind": content["kind"],
            "status": content["status"], "detail": content["detail"]})
    return {"content": body.content.model_dump(mode="json"), "citations": citations, "links": links, "source_refs": source_refs}


async def create(db, actor, case_id, review_id, body):
    row = await review.session(db, actor, case_id, review_id, write=True)
    fp = review.digest(body.model_dump(mode="json"))
    prior = await db.get(ReviewEvidence, body.id)
    if prior:
        if prior.session_id != row.id or prior.organization_id != row.organization_id or prior.creation_fingerprint != fp:
            review.conflict()
        return output(prior, await revision_for(db, prior, prior.version))
    value = await validate_value(db, row, body.id, body)
    entries = await current_entries(db, row)
    if len(entries) >= MAX_ENTRIES:
        raise HTTPException(422, "This review has reached the 300 evidence-record limit, including dismissed records")
    origin = {"kind": "manual"}
    if body.candidate_key:
        from app.services.review_evidence_checks import collect
        scan = await collect(db, row, body.candidate_source_ids, entries)
        candidate = next((c for c in scan["items"] if c["key"] == body.candidate_key), None)
        if candidate is None:
            raise HTTPException(409, "This candidate changed or was already captured. Refresh local checks before saving.")
        origin = {"kind": "local_candidate", "candidate": candidate}
    confirm_candidate(value, origin)
    if not await review.insert_once(db, ReviewEvidence, id=body.id, session_id=row.id,
        organization_id=row.organization_id, version=1, creation_fingerprint=fp, origin_key=body.candidate_key):
        raise HTTPException(409, "This record or candidate was already saved. Refresh the register.")
    value["origin"] = origin
    if not await review.insert_once(db, ReviewEvidenceRevision, id=body.id, entry_id=body.id,
        organization_id=row.organization_id, number=1, review_version=row.version,
        payload=review.encode(value), request_fingerprint=fp):
        review.conflict()
    review.audit(db, actor, "evidence_created", body.id)
    await db.flush()
    entry = await db.get(ReviewEvidence, body.id)
    return output(entry, await revision_for(db, entry, 1))


async def save(db, actor, case_id, review_id, entry_id, body):
    row = await review.session(db, actor, case_id, review_id, write=True)
    entry = await entry_for(db, row, entry_id)
    fp = review.digest({"entry_id": str(entry_id), **body.model_dump(mode="json")})
    prior = await db.get(ReviewEvidenceRevision, body.request_id)
    if prior:
        if prior.entry_id != entry.id or prior.organization_id != row.organization_id or prior.request_fingerprint != fp or prior.number != entry.version:
            review.conflict()
        return output(entry, prior)
    if body.entry_version != entry.version:
        raise HTTPException(409, "This evidence record changed. Reload before saving; keep your unsaved wording.")
    value = await validate_value(db, row, entry.id, body)
    value["origin"] = review.decode((await revision_for(db, entry, entry.version)).payload)["origin"]
    confirm_candidate(value, value["origin"])
    if not await review.insert_once(db, ReviewEvidenceRevision, id=body.request_id, entry_id=entry.id,
        organization_id=row.organization_id, number=entry.version + 1, review_version=row.version,
        payload=review.encode(value), request_fingerprint=fp):
        review.conflict()
    entry.version += 1
    review.audit(db, actor, "evidence_revision_saved", entry.id)
    await db.flush()
    return output(entry, await revision_for(db, entry, entry.version))


async def listing(db, actor, case_id, review_id, kind, state, chronology, offset, limit):
    row = await review.session(db, actor, case_id, review_id)
    all_items = await current_entries(db, row)
    items = [i for i in all_items if (not kind or i["content"]["kind"] == kind) and
        (not state or i["content"]["status"] == state)]
    if chronology:
        items = [i for i in items if i["content"]["kind"] == "event" and i["content"]["status"] == "confirmed"]
        items.sort(key=lambda i: (i["content"]["event_date"] is None, i["content"]["event_date"] or "", str(i["id"])))
    else:
        items.reverse()
    return {"items": items[offset:offset + limit], "total": len(items), "total_records": len(all_items),
        "version": row.version, "counts": {s: sum(i["content"]["status"] == s for i in all_items)
        for s in ("candidate", "confirmed", "dismissed")}}


async def detail(db, actor, case_id, review_id, entry_id):
    row = await review.session(db, actor, case_id, review_id)
    entry = await entry_for(db, row, entry_id)
    return output(entry, await revision_for(db, entry, entry.version))


async def history(db, actor, case_id, review_id, entry_id, offset, limit):
    row = await review.session(db, actor, case_id, review_id)
    entry = await entry_for(db, row, entry_id)
    rows = (await db.scalars(select(ReviewEvidenceRevision).where(ReviewEvidenceRevision.entry_id == entry.id,
        ReviewEvidenceRevision.organization_id == row.organization_id).order_by(ReviewEvidenceRevision.number.desc())
        .offset(offset).limit(limit + 1))).all()
    return {"items": [output(entry, rev) for rev in rows[:limit]], "has_more": len(rows) > limit}
