"""Manual Studio storage. No AI, source ingestion, or implicit matter publication."""
import hashlib
import json
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app.models.audit import AuditLog
from app.models.case import Case
from app.models.matter import CaseShare
from app.models.organization import Organization
from app.models.user import User
from app.models.drafting_studio import StudioDraft, StudioDraftRevision, StudioTemplate, StudioTemplateRevision
from app.services.case_access import grant_from_case, require_case_access
from app.services.crypto_at_rest import decrypt_text, encrypt_bytes


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def digest(value):
    return hashlib.sha256(canonical(value).encode()).hexdigest()


def encode(value):
    return encrypt_bytes(canonical(value).encode()).decode()


def decode(value):
    return json.loads(decrypt_text(value))


def missing():
    raise HTTPException(404, "Drafting Studio resource not found")


def conflict():
    raise HTTPException(409, "This record or request changed. Refresh before saving; keep your unsaved text.")


def check_version(row, expected):
    if row.version != expected:
        conflict()


def admin(actor):
    return actor.organization_role in ("admin", "super_admin")


def require_admin(actor):
    if not admin(actor):
        raise HTTPException(403, "Organization administrator permission required to manage firm templates")


async def lock_actor(db, actor):
    # Match membership/deletion lock order. Every Studio response rechecks membership.
    await db.execute(select(Organization.id).where(Organization.id == actor.organization_id).with_for_update())
    fresh = await db.scalar(select(User).where(User.id == actor.id,
        User.organization_id == actor.organization_id, User.is_active.is_(True),
        User.deleted_at.is_(None), User.email_verified_at.is_not(None))
        .execution_options(populate_existing=True))
    if fresh is None:
        raise HTTPException(401, "User inactive or missing")


async def matter_access(db, actor, case_id, *, write=False):
    await lock_actor(db, actor)
    # Existing share mutations lock the share row on UPDATE/DELETE. Keep it stable
    # through this transaction, and protect against concurrent matter deletion.
    await db.execute(select(Case.id).where(Case.id == case_id).with_for_update())
    await db.execute(select(CaseShare.id).where(CaseShare.case_id == case_id,
        CaseShare.grantee_user_id == actor.id).with_for_update())
    case = await require_case_access(db, actor.id, case_id, min_role="editor" if write else "viewer")
    grant = grant_from_case(case)
    if not grant or grant.folder_id:
        raise HTTPException(403, "Drafting Studio requires access to the whole matter")


def audit(db, actor, action, row_id):
    db.add(AuditLog(user_id=actor.id, action=f"studio.{action}", resource_type="drafting_studio",
        resource_id=str(row_id), meta={"organization_id": str(actor.organization_id)}))


async def insert_once(db, model, **values):
    return await db.scalar(insert(model).values(**values).on_conflict_do_nothing().returning(model.id))


async def template(db, actor, template_id, *, manage=False):
    await lock_actor(db, actor)
    if manage:
        require_admin(actor)
    query = select(StudioTemplate).where(StudioTemplate.id == template_id,
        StudioTemplate.organization_id == actor.organization_id)
    if not admin(actor):
        query = query.where(StudioTemplate.archived.is_(False), StudioTemplate.published_number.is_not(None))
    row = await db.scalar(query.with_for_update())
    if row is None:
        missing()
    return row


async def template_revision(db, row, number):
    result = await db.scalar(select(StudioTemplateRevision).where(
        StudioTemplateRevision.template_id == row.id, StudioTemplateRevision.organization_id == row.organization_id,
        StudioTemplateRevision.number == number))
    if result is None:
        missing()
    return result


async def template_out(db, actor, row, *, content=True):
    number = row.current_number if admin(actor) else row.published_number
    rev = await template_revision(db, row, number)
    value = decode(rev.payload)
    return {"id": row.id, "version": row.version, "revision": number,
        "published_revision": row.published_number, "archived": row.archived,
        "can_manage": admin(actor), "created_at": row.created_at,
        **({"content": value} if content else {"name": value["name"], "category": value["category"]})}


async def draft(db, actor, case_id, draft_id, *, write=False):
    await matter_access(db, actor, case_id, write=write)
    row = await db.scalar(select(StudioDraft).where(StudioDraft.id == draft_id,
        StudioDraft.case_id == case_id, StudioDraft.author_id == actor.id,
        StudioDraft.organization_id == actor.organization_id).with_for_update())
    if row is None:
        missing()
    return row


async def draft_revision(db, row, number):
    result = await db.scalar(select(StudioDraftRevision).where(StudioDraftRevision.draft_id == row.id,
        StudioDraftRevision.organization_id == row.organization_id, StudioDraftRevision.number == number))
    if result is None:
        missing()
    return result


async def draft_out(db, row, *, number=None, content=True):
    rev = await draft_revision(db, row, number or row.version)
    value = decode(rev.payload)
    return {"id": row.id, "case_id": row.case_id, "author_id": row.author_id,
        "version": row.version, "revision": rev.number, "archived": row.archived,
        "created_at": row.created_at, "saved_at": rev.created_at,
        **({"content": value["content"], "template": value["template"],
            "revision_archived": value["archived"]} if content else {"title": value["content"]["title"]})}


async def create_template(db, actor, body):
    await lock_actor(db, actor)
    require_admin(actor)
    value = body.content.model_dump(mode="json")
    fp = digest(value)
    added = await insert_once(db, StudioTemplate, id=body.id, organization_id=actor.organization_id,
        created_by_id=actor.id, creation_fingerprint=fp, version=1, current_number=1, archived=False)
    row = await db.get(StudioTemplate, body.id)
    if not added:
        if row.organization_id != actor.organization_id or row.created_by_id != actor.id or row.creation_fingerprint != fp or row.version != 1:
            conflict()
    else:
        revision_added = await insert_once(db, StudioTemplateRevision, id=body.id, template_id=row.id,
            organization_id=actor.organization_id, number=1, author_id=actor.id, payload=encode(value), request_fingerprint=fp)
        if not revision_added:
            conflict()
        audit(db, actor, "template_created", row.id)
    return await template_out(db, actor, row)


async def save_template(db, actor, template_id, body):
    row = await template(db, actor, template_id, manage=True)
    fp = digest(body.model_dump(mode="json"))
    prior = await db.get(StudioTemplateRevision, body.request_id)
    if prior:
        if prior.template_id != row.id or prior.organization_id != actor.organization_id or prior.author_id != actor.id or prior.request_fingerprint != fp or prior.number != row.current_number:
            conflict()
        return await template_out(db, actor, row)
    check_version(row, body.version)
    if row.archived:
        raise HTTPException(409, "Restore this template before editing it")
    number = row.version + 1
    added = await insert_once(db, StudioTemplateRevision, id=body.request_id, template_id=row.id,
        organization_id=actor.organization_id, number=number, author_id=actor.id,
        payload=encode(body.content.model_dump(mode="json")), request_fingerprint=fp)
    if not added:
        conflict()
    row.version = row.current_number = number
    await db.flush()
    audit(db, actor, "template_saved", row.id)
    return await template_out(db, actor, row)


async def create_draft(db, actor, case_id, body):
    await matter_access(db, actor, case_id, write=True)
    fp = digest(body.model_dump(mode="json"))
    prior = await db.get(StudioDraft, body.id)
    if prior:
        if prior.organization_id != actor.organization_id or prior.author_id != actor.id or prior.case_id != case_id or prior.creation_fingerprint != fp or prior.version != 1:
            conflict()
        return await draft_out(db, prior)
    content = body.content.model_dump(mode="json")
    provenance = None
    if body.template_id:
        row = await template(db, actor, body.template_id)
        if row.archived or row.published_number is None:
            missing()
        if row.published_number != body.template_revision:
            raise HTTPException(409, "The published template changed. Review it before starting a draft.")
        rev = await template_revision(db, row, row.published_number)
        snapshot = decode(rev.payload)
        content["body_markdown"] = snapshot["body_markdown"]
        provenance = {"id": str(row.id), "revision": rev.number, "content": snapshot}
    added = await insert_once(db, StudioDraft, id=body.id, organization_id=actor.organization_id,
        case_id=case_id, author_id=actor.id, creation_fingerprint=fp, version=1, archived=False)
    if not added:
        conflict()
    revision_added = await insert_once(db, StudioDraftRevision, id=body.id, draft_id=body.id, organization_id=actor.organization_id,
        number=1, request_fingerprint=fp, payload=encode({"content": content, "template": provenance, "archived": False}))
    if not revision_added:
        conflict()
    audit(db, actor, "draft_created", body.id)
    return await draft_out(db, await db.get(StudioDraft, body.id))


async def save_draft(db, actor, case_id, draft_id, body):
    row = await draft(db, actor, case_id, draft_id, write=True)
    fp = digest(body.model_dump(mode="json"))
    prior = await db.get(StudioDraftRevision, body.request_id)
    if prior:
        if prior.draft_id != row.id or prior.organization_id != actor.organization_id or prior.request_fingerprint != fp or prior.number != row.version:
            conflict()
        return await draft_out(db, row)
    check_version(row, body.version)
    old = decode((await draft_revision(db, row, row.version)).payload)
    value = {"content": body.content.model_dump(mode="json"), "template": old["template"], "archived": body.archived}
    added = await insert_once(db, StudioDraftRevision, id=body.request_id, draft_id=row.id,
        organization_id=actor.organization_id, number=row.version + 1, payload=encode(value), request_fingerprint=fp)
    if not added:
        conflict()
    row.version += 1
    row.archived = body.archived
    await db.flush()
    audit(db, actor, "draft_saved", row.id)
    return await draft_out(db, row)
