"""Case ownership + vault share ACL (including folder-scoped shares)."""

from __future__ import annotations

from dataclasses import dataclass
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.models.user import User
from sqlalchemy.orm import aliased
from app.models.case import Case, CaseFolder
from app.models.matter import CaseShare
from app.models.research import UploadedDocument

ROLE_RANK = {"viewer": 1, "editor": 2, "owner": 3}


@dataclass
class AccessGrant:
    role: str
    folder_id: UUID | None = None  # None = whole matter
    share_id: UUID | None = None


def _rank(role: str | None) -> int:
    return ROLE_RANK.get(role or "", 0)


async def case_role(db, user_id: UUID, case_id: UUID) -> str | None:
    grant = await get_access_grant(db, user_id, case_id)
    return grant.role if grant else None


async def get_access_grant(db, user_id: UUID, case_id: UUID) -> AccessGrant | None:
    case = (
        await db.execute(select(Case).where(Case.id == case_id, Case.deleted_at.is_(None)))
    ).scalar_one_or_none()
    if not case:
        return None
    viewer = await db.get(User, user_id)
    owner = await db.get(User, case.user_id)
    if not viewer or not owner or viewer.organization_id != owner.organization_id:
        return None
    if case.user_id == user_id:
        return AccessGrant(role="owner", folder_id=None)
    share = (
        await db.execute(
            select(CaseShare).where(CaseShare.case_id == case_id, CaseShare.grantee_user_id == user_id)
        )
    ).scalar_one_or_none()
    if not share:
        return None
    return AccessGrant(role=share.role, folder_id=share.folder_id, share_id=share.id)


async def require_case_access(
    db,
    user_id: UUID,
    case_id: UUID,
    *,
    min_role: str = "viewer",
    with_docs: bool = False,
) -> Case:
    q = select(Case).where(Case.id == case_id, Case.deleted_at.is_(None))
    if with_docs:
        q = q.options(
            selectinload(Case.documents),
            selectinload(Case.folders),
            selectinload(Case.parties),
            selectinload(Case.issues),
            selectinload(Case.exhibits),
            selectinload(Case.timeline_events),
            selectinload(Case.shares),
        )
    case = (await db.execute(q)).scalar_one_or_none()
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    grant = await get_access_grant(db, user_id, case_id)
    if not grant or _rank(grant.role) < _rank(min_role):
        raise HTTPException(status_code=404, detail="Case not found")
    # Attach grant for downstream filtering (non-persistent attribute)
    case._access_grant = grant  # type: ignore[attr-defined]
    if with_docs and grant.folder_id:
        allowed = await folder_subtree_ids(db, case_id, grant.folder_id)
        case.documents = [d for d in (case.documents or []) if d.folder_id in allowed]
        case.folders = [f for f in (case.folders or []) if f.id in allowed or f.id == grant.folder_id]
    return case


async def folder_subtree_ids(db, case_id: UUID, root_folder_id: UUID) -> set[UUID]:
    """Folder + all descendants under a case."""
    rows = (
        await db.execute(select(CaseFolder).where(CaseFolder.case_id == case_id))
    ).scalars().all()
    by_parent: dict[UUID | None, list[CaseFolder]] = {}
    for f in rows:
        by_parent.setdefault(f.parent_id, []).append(f)
    out: set[UUID] = set()
    stack = [root_folder_id]
    while stack:
        cur = stack.pop()
        if cur in out:
            continue
        out.add(cur)
        for child in by_parent.get(cur, []):
            stack.append(child.id)
    return out


def filter_documents_for_grant(
    docs: list[UploadedDocument],
    grant: AccessGrant | None,
) -> list[UploadedDocument]:
    if not grant or not grant.folder_id:
        return list(docs)
    # Caller should pass precomputed allowed set when possible; here exact folder only
    return [d for d in docs if d.folder_id == grant.folder_id]


async def filter_documents_async(
    db,
    case_id: UUID,
    docs: list[UploadedDocument],
    grant: AccessGrant | None,
) -> list[UploadedDocument]:
    if not grant or not grant.folder_id:
        return list(docs)
    allowed = await folder_subtree_ids(db, case_id, grant.folder_id)
    return [d for d in docs if d.folder_id in allowed]


async def accessible_case_ids(db, user_id: UUID) -> list[UUID]:
    owned = (
        await db.execute(select(Case.id).where(Case.user_id == user_id, Case.deleted_at.is_(None)))
    ).scalars().all()
    owner = aliased(User)
    viewer = await db.get(User, user_id)
    shared_rows = (
        await db.execute(
            select(CaseShare.case_id)
            .join(Case, Case.id == CaseShare.case_id)
            .join(owner, owner.id == Case.user_id)
            .where(CaseShare.grantee_user_id == user_id, Case.deleted_at.is_(None), owner.organization_id == viewer.organization_id)
        )
    ).scalars().all()
    return list({*owned, *shared_rows})


def grant_from_case(case: Case) -> AccessGrant | None:
    return getattr(case, "_access_grant", None)
