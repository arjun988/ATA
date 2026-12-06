"""Matter workspace: parties, issues, timeline, exhibits, shares, ask, briefs."""

from __future__ import annotations

from datetime import date, datetime
from uuid import UUID

from fastapi import APIRouter, HTTPException, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from app.api.deps import CurrentUser, DbSession
from app.models.matter import CaseExhibit, CaseIssue, CaseParty, CaseShare, CaseTimelineEvent
from app.models.research import UploadedDocument
from app.models.user import User
from app.services.case_access import filter_documents_async, grant_from_case, require_case_access
from app.services.matter_intel import ask_matter, build_issue_brief

router = APIRouter(prefix="/cases", tags=["matter"])


# ── schemas ──────────────────────────────────────────────────────────────


class PartyIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    role: str = "other"
    notes: str | None = None


class IssueIn(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    status: str = "open"
    priority: str = "medium"


class TimelineIn(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    event_date: date | None = None
    description: str | None = None
    source_document_id: UUID | None = None
    exhibit_id: UUID | None = None


class ExhibitIn(BaseModel):
    exhibit_no: str = Field(min_length=1, max_length=40)
    label: str = Field(min_length=1, max_length=300)
    document_id: UUID | None = None
    event_date: date | None = None
    notes: str | None = None
    binder_order: int = 0


class ExhibitFromDocIn(BaseModel):
    document_id: UUID
    exhibit_no: str | None = None
    label: str | None = None
    notes: str | None = None


class ShareIn(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    role: str = "viewer"
    folder_id: UUID | None = None


class AskIn(BaseModel):
    question: str = Field(min_length=3, max_length=8000)
    language: str = "en"


class StrategyIn(BaseModel):
    strategy: str | None = None
    summary: str | None = None


# ── helpers ──────────────────────────────────────────────────────────────


def _party_out(p: CaseParty) -> dict:
    return {
        "id": p.id,
        "name": p.name,
        "role": p.role,
        "notes": p.notes,
        "created_at": p.created_at,
        "updated_at": p.updated_at,
    }


def _issue_out(i: CaseIssue) -> dict:
    return {
        "id": i.id,
        "title": i.title,
        "status": i.status,
        "priority": i.priority,
        "authorities": i.authorities or [],
        "outline": i.outline,
        "created_at": i.created_at,
        "updated_at": i.updated_at,
    }


def _event_out(e: CaseTimelineEvent) -> dict:
    return {
        "id": e.id,
        "title": e.title,
        "event_date": e.event_date.isoformat() if e.event_date else None,
        "description": e.description,
        "source_document_id": e.source_document_id,
        "exhibit_id": e.exhibit_id,
        "created_at": e.created_at,
    }


def _exhibit_out(x: CaseExhibit) -> dict:
    return {
        "id": x.id,
        "exhibit_no": x.exhibit_no,
        "label": x.label,
        "document_id": x.document_id,
        "event_date": x.event_date.isoformat() if x.event_date else None,
        "notes": x.notes,
        "binder_order": x.binder_order,
        "created_at": x.created_at,
    }


async def _rollup_docs(db, case_id: UUID, grant) -> tuple[list[UploadedDocument], dict]:
    docs = (
        await db.execute(select(UploadedDocument).where(UploadedDocument.case_id == case_id))
    ).scalars().all()
    docs = await filter_documents_async(db, case_id, list(docs), grant) if grant else []
    provisions: list[dict] = []
    articles: list[dict] = []
    next_steps: list[str] = []
    seen_p: set[str] = set()
    seen_a: set[str] = set()
    for d in docs:
        analysis = d.analysis or {}
        for p in analysis.get("provisions") or []:
            ref = (p.get("ref") if isinstance(p, dict) else str(p)) or ""
            if ref and ref.lower() not in seen_p:
                seen_p.add(ref.lower())
                provisions.append(p if isinstance(p, dict) else {"ref": ref})
        for a in analysis.get("articles") or []:
            ref = (a.get("ref") if isinstance(a, dict) else str(a)) or ""
            if ref and ref.lower() not in seen_a:
                seen_a.add(ref.lower())
                articles.append(a if isinstance(a, dict) else {"ref": ref})
        for s in analysis.get("next_steps") or []:
            if s and s not in next_steps:
                next_steps.append(str(s))
    return list(docs), {
        "provisions": provisions[:30],
        "articles": articles[:20],
        "next_steps": next_steps[:15],
        "document_count": len(docs),
    }


async def _matter_block(db, case, grant=None, question: str | None = None) -> str:
    from app.services.case_access import filter_documents_async
    from app.services.crypto_at_rest import plain_document_text
    from app.services.vault_rag import format_rag_block, retrieve_matter_chunks

    if grant is None:
        return "No authorized document context is available."
    header = f"CASE: {case.title}\nJurisdiction: {case.jurisdiction or 'India'}\n"
    if not grant.folder_id:
        header += f"Summary: {case.summary or 'n/a'}\nStrategy: {case.strategy or 'n/a'}\n"
    if question:
        chunks = await retrieve_matter_chunks(
            db, case_id=case.id, question=question, grant=grant, top_k=10
        )
        if chunks:
            return header + f"\nRETRIEVED EVIDENCE CHUNKS:\n{format_rag_block(chunks)}"

    docs, _ = await _rollup_docs(db, case.id, grant)
    fallback_note = "No keyword matches; the following is bounded authorized context, not semantic retrieval.\n" if question else ""
    if grant.folder_id:
        return header + fallback_note + "\n".join(f"### {d.filename}\n{plain_document_text(d)[:3000]}" for d in docs)[:24000]
    parties = (
        await db.execute(select(CaseParty).where(CaseParty.case_id == case.id))
    ).scalars().all()
    issues = (
        await db.execute(select(CaseIssue).where(CaseIssue.case_id == case.id))
    ).scalars().all()
    exhibits = (
        await db.execute(
            select(CaseExhibit).where(CaseExhibit.case_id == case.id).order_by(CaseExhibit.binder_order)
        )
    ).scalars().all()
    events = (
        await db.execute(
            select(CaseTimelineEvent)
            .where(CaseTimelineEvent.case_id == case.id)
            .order_by(CaseTimelineEvent.event_date.nulls_last())
        )
    ).scalars().all()
    lines = [
        fallback_note,
        f"CASE: {case.title}",
        f"Jurisdiction: {case.jurisdiction or 'India'}",
        f"Summary: {case.summary or 'n/a'}",
        f"Strategy: {case.strategy or 'n/a'}",
        "PARTIES:",
    ]
    for p in parties:
        lines.append(f"- {p.name} ({p.role}): {p.notes or ''}")
    lines.append("ISSUES:")
    for i in issues:
        lines.append(f"- {i.title} [{i.status}/{i.priority}]")
        if i.outline:
            lines.append(i.outline[:800])
    lines.append("EXHIBIT BINDER:")
    for x in exhibits:
        lines.append(f"Exhibit {x.exhibit_no}: {x.label} (doc={x.document_id})")
    lines.append("TIMELINE:")
    for e in events:
        lines.append(f"- {e.event_date or '?'}: {e.title} — {e.description or ''}")
    lines.append("DOCUMENTS:")
    for d in docs:
        text = plain_document_text(d)
        analysis = d.analysis or {}
        lines.append(f"### File: {d.filename} ({d.doc_kind})")
        lines.append(f"Summary: {analysis.get('summary') or ''}")
        lines.append(text[:3000])
    return "\n".join(lines)


# ── strategy ─────────────────────────────────────────────────────────────


@router.patch("/{case_id}/strategy")
async def update_strategy(case_id: UUID, body: StrategyIn, user: CurrentUser, db: DbSession) -> dict:
    case = await require_case_access(db, user.id, case_id, min_role="editor")
    if body.strategy is not None:
        case.strategy = body.strategy
    if body.summary is not None:
        case.summary = body.summary
    await db.flush()
    return {"id": case.id, "strategy": case.strategy, "summary": case.summary}


# ── parties ──────────────────────────────────────────────────────────────


@router.get("/{case_id}/parties")
async def list_parties(case_id: UUID, user: CurrentUser, db: DbSession) -> list[dict]:
    await require_case_access(db, user.id, case_id, min_role="viewer")
    rows = (
        await db.execute(select(CaseParty).where(CaseParty.case_id == case_id).order_by(CaseParty.created_at))
    ).scalars().all()
    return [_party_out(r) for r in rows]


@router.post("/{case_id}/parties", status_code=status.HTTP_201_CREATED)
async def create_party(case_id: UUID, body: PartyIn, user: CurrentUser, db: DbSession) -> dict:
    await require_case_access(db, user.id, case_id, min_role="editor")
    row = CaseParty(case_id=case_id, name=body.name.strip(), role=body.role[:40], notes=body.notes)
    db.add(row)
    await db.flush()
    return _party_out(row)


@router.delete("/{case_id}/parties/{party_id}", status_code=status.HTTP_204_NO_CONTENT, response_class=Response)
async def delete_party(case_id: UUID, party_id: UUID, user: CurrentUser, db: DbSession) -> Response:
    await require_case_access(db, user.id, case_id, min_role="editor")
    row = (
        await db.execute(select(CaseParty).where(CaseParty.id == party_id, CaseParty.case_id == case_id))
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Party not found")
    await db.delete(row)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ── issues ───────────────────────────────────────────────────────────────


@router.get("/{case_id}/issues")
async def list_issues(case_id: UUID, user: CurrentUser, db: DbSession) -> list[dict]:
    await require_case_access(db, user.id, case_id, min_role="viewer")
    rows = (
        await db.execute(select(CaseIssue).where(CaseIssue.case_id == case_id).order_by(CaseIssue.created_at))
    ).scalars().all()
    return [_issue_out(r) for r in rows]


@router.post("/{case_id}/issues", status_code=status.HTTP_201_CREATED)
async def create_issue(case_id: UUID, body: IssueIn, user: CurrentUser, db: DbSession) -> dict:
    await require_case_access(db, user.id, case_id, min_role="editor")
    row = CaseIssue(
        case_id=case_id,
        title=body.title.strip(),
        status=body.status[:40],
        priority=body.priority[:20],
    )
    db.add(row)
    await db.flush()
    return _issue_out(row)


@router.post("/{case_id}/issues/{issue_id}/brief")
async def issue_brief(case_id: UUID, issue_id: UUID, user: CurrentUser, db: DbSession) -> dict:
    case = await require_case_access(db, user.id, case_id, min_role="editor")
    issue = (
        await db.execute(select(CaseIssue).where(CaseIssue.id == issue_id, CaseIssue.case_id == case_id))
    ).scalar_one_or_none()
    if not issue:
        raise HTTPException(status_code=404, detail="Issue not found")
    snapshot = {
        "id": issue.id,
        "title": issue.title,
        "status": issue.status,
        "priority": issue.priority,
        "created_at": issue.created_at.isoformat() if issue.created_at else None,
    }
    jurisdiction = case.jurisdiction
    summary = case.summary
    strategy = case.strategy
    _, rollup = await _rollup_docs(db, case_id, grant_from_case(case))
    # Detach ORM work before long LLM await
    await db.commit()
    result = await build_issue_brief(
        issue_title=snapshot["title"],
        jurisdiction=jurisdiction,
        rollup=rollup,
        matter_summary=summary,
        strategy=strategy,
    )
    from sqlalchemy import update as sa_update

    await db.execute(
        sa_update(CaseIssue)
        .where(CaseIssue.id == issue_id)
        .values(authorities=result["authorities"], outline=result["outline"])
    )
    await db.commit()
    return {
        **snapshot,
        "authorities": result["authorities"],
        "outline": result["outline"],
        "updated_at": datetime.utcnow().isoformat() + "Z",
    }


@router.delete("/{case_id}/issues/{issue_id}", status_code=status.HTTP_204_NO_CONTENT, response_class=Response)
async def delete_issue(case_id: UUID, issue_id: UUID, user: CurrentUser, db: DbSession) -> Response:
    await require_case_access(db, user.id, case_id, min_role="editor")
    row = (
        await db.execute(select(CaseIssue).where(CaseIssue.id == issue_id, CaseIssue.case_id == case_id))
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Issue not found")
    await db.delete(row)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ── timeline ─────────────────────────────────────────────────────────────


@router.get("/{case_id}/timeline")
async def list_timeline(case_id: UUID, user: CurrentUser, db: DbSession) -> list[dict]:
    await require_case_access(db, user.id, case_id, min_role="viewer")
    rows = (
        await db.execute(
            select(CaseTimelineEvent)
            .where(CaseTimelineEvent.case_id == case_id)
            .order_by(CaseTimelineEvent.event_date.nulls_last(), CaseTimelineEvent.created_at)
        )
    ).scalars().all()
    return [_event_out(r) for r in rows]


@router.post("/{case_id}/timeline", status_code=status.HTTP_201_CREATED)
async def create_timeline(case_id: UUID, body: TimelineIn, user: CurrentUser, db: DbSession) -> dict:
    await require_case_access(db, user.id, case_id, min_role="editor")
    row = CaseTimelineEvent(
        case_id=case_id,
        title=body.title.strip(),
        event_date=body.event_date,
        description=body.description,
        source_document_id=body.source_document_id,
        exhibit_id=body.exhibit_id,
    )
    db.add(row)
    await db.flush()
    return _event_out(row)


@router.delete(
    "/{case_id}/timeline/{event_id}", status_code=status.HTTP_204_NO_CONTENT, response_class=Response
)
async def delete_timeline(case_id: UUID, event_id: UUID, user: CurrentUser, db: DbSession) -> Response:
    await require_case_access(db, user.id, case_id, min_role="editor")
    row = (
        await db.execute(
            select(CaseTimelineEvent).where(
                CaseTimelineEvent.id == event_id, CaseTimelineEvent.case_id == case_id
            )
        )
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Event not found")
    await db.delete(row)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ── exhibits ─────────────────────────────────────────────────────────────


@router.get("/{case_id}/exhibits")
async def list_exhibits(case_id: UUID, user: CurrentUser, db: DbSession) -> list[dict]:
    await require_case_access(db, user.id, case_id, min_role="viewer")
    rows = (
        await db.execute(
            select(CaseExhibit).where(CaseExhibit.case_id == case_id).order_by(CaseExhibit.binder_order)
        )
    ).scalars().all()
    return [_exhibit_out(r) for r in rows]


@router.post("/{case_id}/exhibits", status_code=status.HTTP_201_CREATED)
async def create_exhibit(case_id: UUID, body: ExhibitIn, user: CurrentUser, db: DbSession) -> dict:
    await require_case_access(db, user.id, case_id, min_role="editor")
    row = CaseExhibit(
        case_id=case_id,
        exhibit_no=body.exhibit_no.strip(),
        label=body.label.strip(),
        document_id=body.document_id,
        event_date=body.event_date,
        notes=body.notes,
        binder_order=body.binder_order,
    )
    db.add(row)
    await db.flush()
    return _exhibit_out(row)


@router.post("/{case_id}/exhibits/from-document", status_code=status.HTTP_201_CREATED)
async def exhibit_from_document(
    case_id: UUID, body: ExhibitFromDocIn, user: CurrentUser, db: DbSession
) -> dict:
    await require_case_access(db, user.id, case_id, min_role="editor")
    doc = (
        await db.execute(
            select(UploadedDocument).where(
                UploadedDocument.id == body.document_id, UploadedDocument.case_id == case_id
            )
        )
    ).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    count = (
        await db.execute(select(func.count()).select_from(CaseExhibit).where(CaseExhibit.case_id == case_id))
    ).scalar_one()
    n = int(count or 0) + 1
    exhibit_no = (body.exhibit_no or f"P-{n}").strip()
    row = CaseExhibit(
        case_id=case_id,
        exhibit_no=exhibit_no,
        label=(body.label or doc.filename).strip()[:300],
        document_id=doc.id,
        notes=body.notes,
        binder_order=n,
    )
    db.add(row)
    # Auto timeline stub
    db.add(
        CaseTimelineEvent(
            case_id=case_id,
            title=f"Exhibit {exhibit_no} filed",
            description=row.label,
            source_document_id=doc.id,
            exhibit_id=None,  # set after flush
        )
    )
    await db.flush()
    # link exhibit on timeline if possible
    ev = (
        await db.execute(
            select(CaseTimelineEvent)
            .where(CaseTimelineEvent.case_id == case_id, CaseTimelineEvent.source_document_id == doc.id)
            .order_by(CaseTimelineEvent.created_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    if ev:
        ev.exhibit_id = row.id
        await db.flush()
    return _exhibit_out(row)


@router.delete(
    "/{case_id}/exhibits/{exhibit_id}", status_code=status.HTTP_204_NO_CONTENT, response_class=Response
)
async def delete_exhibit(case_id: UUID, exhibit_id: UUID, user: CurrentUser, db: DbSession) -> Response:
    await require_case_access(db, user.id, case_id, min_role="editor")
    row = (
        await db.execute(
            select(CaseExhibit).where(CaseExhibit.id == exhibit_id, CaseExhibit.case_id == case_id)
        )
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Exhibit not found")
    await db.delete(row)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ── shares (ACL) ─────────────────────────────────────────────────────────


@router.get("/{case_id}/shares")
async def list_shares(case_id: UUID, user: CurrentUser, db: DbSession) -> list[dict]:
    await require_case_access(db, user.id, case_id, min_role="owner")
    rows = (
        await db.execute(select(CaseShare).where(CaseShare.case_id == case_id))
    ).scalars().all()
    out = []
    for s in rows:
        u = (await db.execute(select(User).where(User.id == s.grantee_user_id))).scalar_one_or_none()
        out.append(
            {
                "id": s.id,
                "grantee_user_id": s.grantee_user_id,
                "email": u.email if u else None,
                "role": s.role,
                "folder_id": s.folder_id,
                "created_at": s.created_at,
            }
        )
    return out


@router.post("/{case_id}/shares", status_code=status.HTTP_201_CREATED)
async def create_share(case_id: UUID, body: ShareIn, user: CurrentUser, db: DbSession) -> dict:
    from app.models.case import CaseFolder

    await require_case_access(db, user.id, case_id, min_role="owner")
    role = body.role if body.role in ("viewer", "editor") else "viewer"
    if body.folder_id:
        folder = (
            await db.execute(
                select(CaseFolder).where(CaseFolder.id == body.folder_id, CaseFolder.case_id == case_id)
            )
        ).scalar_one_or_none()
        if not folder:
            raise HTTPException(status_code=404, detail="Folder not found on this case")
    grantee = (
        await db.execute(select(User).where(User.email == body.email.strip().lower(), User.organization_id == user.organization_id, User.is_active.is_(True), User.email_verified_at.is_not(None), User.deleted_at.is_(None)))
    ).scalar_one_or_none()
    if not grantee:
        raise HTTPException(status_code=404, detail="User with that email not found")
    if grantee.id == user.id:
        raise HTTPException(status_code=400, detail="Cannot share with yourself")
    existing = (
        await db.execute(
            select(CaseShare).where(
                CaseShare.case_id == case_id, CaseShare.grantee_user_id == grantee.id
            )
        )
    ).scalar_one_or_none()
    if existing:
        existing.role = role
        existing.folder_id = body.folder_id
        await db.flush()
        return {
            "id": existing.id,
            "grantee_user_id": grantee.id,
            "email": grantee.email,
            "role": existing.role,
            "folder_id": existing.folder_id,
            "created_at": existing.created_at,
        }
    row = CaseShare(
        case_id=case_id,
        grantee_user_id=grantee.id,
        role=role,
        folder_id=body.folder_id,
    )
    db.add(row)
    await db.flush()
    return {
        "id": row.id,
        "grantee_user_id": grantee.id,
        "email": grantee.email,
        "role": row.role,
        "folder_id": row.folder_id,
        "created_at": row.created_at,
    }


@router.delete(
    "/{case_id}/shares/{share_id}", status_code=status.HTTP_204_NO_CONTENT, response_class=Response
)
async def delete_share(case_id: UUID, share_id: UUID, user: CurrentUser, db: DbSession) -> Response:
    await require_case_access(db, user.id, case_id, min_role="owner")
    row = (
        await db.execute(select(CaseShare).where(CaseShare.id == share_id, CaseShare.case_id == case_id))
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Share not found")
    await db.delete(row)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ── matter-wide ask ──────────────────────────────────────────────────────


@router.post("/{case_id}/ask")
async def ask_case(case_id: UUID, body: AskIn, user: CurrentUser, db: DbSession) -> dict:
    from app.services.case_access import get_access_grant

    case = await require_case_access(db, user.id, case_id, min_role="viewer")
    grant = await get_access_grant(db, user.id, case_id)
    block = await _matter_block(db, case, grant=grant, question=body.question.strip())
    _, rollup = await _rollup_docs(db, case_id, grant)
    sources = []
    for p in rollup.get("provisions") or []:
        if isinstance(p, dict) and p.get("ref"):
            sources.append({"title": p["ref"], "provision_ref": p["ref"], "snippet": p.get("why") or ""})
    for a in rollup.get("articles") or []:
        if isinstance(a, dict) and a.get("ref"):
            sources.append({"title": a["ref"], "provision_ref": a["ref"], "snippet": a.get("why") or ""})
    await db.commit()
    return await ask_matter(
        question=body.question.strip(),
        matter_block=block,
        sources=sources,
        language=body.language or "en",
    )


@router.get("/{case_id}/workspace")
async def matter_workspace(case_id: UUID, user: CurrentUser, db: DbSession) -> dict:
    case = await require_case_access(db, user.id, case_id, min_role="viewer", with_docs=True)
    parties = (
        await db.execute(select(CaseParty).where(CaseParty.case_id == case_id))
    ).scalars().all()
    issues = (
        await db.execute(select(CaseIssue).where(CaseIssue.case_id == case_id))
    ).scalars().all()
    exhibits = (
        await db.execute(
            select(CaseExhibit).where(CaseExhibit.case_id == case_id).order_by(CaseExhibit.binder_order)
        )
    ).scalars().all()
    events = (
        await db.execute(
            select(CaseTimelineEvent)
            .where(CaseTimelineEvent.case_id == case_id)
            .order_by(CaseTimelineEvent.event_date.nulls_last())
        )
    ).scalars().all()
    return {
        "id": case.id,
        "title": case.title,
        "strategy": case.strategy,
        "summary": case.summary,
        "data_region": case.data_region or "IN",
        "parties": [_party_out(p) for p in parties],
        "issues": [_issue_out(i) for i in issues],
        "exhibits": [_exhibit_out(x) for x in exhibits],
        "timeline": [_event_out(e) for e in events],
    }
