"""One organization per account. Administrators never cross organization boundaries."""
from datetime import datetime, timezone
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.api.deps import CurrentUser, DbSession
from app.core.security import hash_password
from app.models.audit import AuditLog
from app.models.organization import EmailAction, Organization
from app.models.user import User
from app.schemas.auth import UserOut
from app.services.email_approval import get_action, issue_email

router = APIRouter(prefix="/organization", tags=["organization"])
OrgRole = Literal["super_admin", "admin", "member"]


async def lock_organization(db, organization_id):
    return (await db.execute(select(Organization).where(Organization.id == organization_id)
        .with_for_update())).scalar_one()


def require_admin(user):
    if not user.is_active or not user.email_verified_at:
        raise HTTPException(403, "Account unavailable")
    if user.organization_role not in ("super_admin", "admin"):
        raise HTTPException(403, "Organization administrator permission required")


def can_manage(user, current_role, new_role):
    require_admin(user)
    if user.organization_role != "super_admin" and (current_role != "member" or new_role != "member"):
        raise HTTPException(403, "Only your organization super admin can manage administrators")


async def protect_last_super_admin(db, user):
    if user.organization_role == "super_admin" and user.is_active:
        count = await db.scalar(select(func.count()).select_from(User).where(
            User.organization_id == user.organization_id, User.organization_role == "super_admin",
            User.is_active.is_(True), User.email_verified_at.is_not(None), User.deleted_at.is_(None)))
        if count <= 1:
            raise HTTPException(409, "Assign another active, verified super admin before removing this access.")


def audit(db, actor, action, resource):
    db.add(AuditLog(user_id=actor.id, action=action, resource_type="organization",
        resource_id=str(actor.organization_id), meta={"target": str(resource)}))


@router.get("")
async def organization(user: CurrentUser, db: DbSession):
    org = await db.get(Organization, user.organization_id)
    return {"id": org.id, "name": org.name, "role": user.organization_role}


class RenameRequest(BaseModel):
    name: str = Field(min_length=2, max_length=200, pattern=r"\S")


@router.patch("")
async def rename(body: RenameRequest, user: CurrentUser, db: DbSession):
    org = await lock_organization(db, user.organization_id)
    await db.refresh(user)
    require_admin(user)
    if user.organization_role != "super_admin":
        raise HTTPException(403, "Super admin permission required")
    org.name = body.name.strip()
    audit(db, user, "organization.rename", org.id)
    return {"id": org.id, "name": org.name, "role": user.organization_role}


@router.get("/members", response_model=list[UserOut])
async def members(user: CurrentUser, db: DbSession):
    require_admin(user)
    return (await db.execute(select(User).where(User.organization_id == user.organization_id,
        User.deleted_at.is_(None)).order_by(User.created_at))).scalars().all()


class MemberUpdate(BaseModel):
    role: OrgRole
    is_active: bool


@router.patch("/members/{member_id}", response_model=UserOut)
async def update_member(member_id: UUID, body: MemberUpdate, user: CurrentUser, db: DbSession):
    require_admin(user)
    await lock_organization(db, user.organization_id)
    await db.refresh(user)  # Recheck after serialization with other role changes.
    member = (await db.execute(select(User).where(User.id == member_id,
        User.organization_id == user.organization_id, User.deleted_at.is_(None)))).scalar_one_or_none()
    if not member:
        raise HTTPException(404, "Member not found")
    can_manage(user, member.organization_role, body.role)
    if member.organization_role == "super_admin" and (body.role != "super_admin" or not body.is_active):
        await protect_last_super_admin(db, member)
    if body.role == "super_admin" and not member.email_verified_at:
        raise HTTPException(409, "A super admin must verify their email first")
    member.organization_role = body.role
    member.is_active = body.is_active
    audit(db, user, "organization.member_updated", member.id)
    await db.flush()
    return member


class InviteRequest(BaseModel):
    email: EmailStr
    role: OrgRole = "member"


@router.post("/invitations", status_code=201)
async def invite(body: InviteRequest, user: CurrentUser, db: DbSession):
    await lock_organization(db, user.organization_id)
    await db.refresh(user)
    can_manage(user, "member", body.role)
    email = body.email.lower()
    existing = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    if existing:
        raise HTTPException(409, "This email already has an account. Existing accounts cannot be moved by invitation.")
    action = await issue_email(db, email=email, organization_id=user.organization_id, purpose="invite", role=body.role)
    audit(db, user, "organization.invited", action.id)
    return {"message": "Invitation sent. The recipient must accept it to gain access."}


@router.get("/invitations")
async def invitations(user: CurrentUser, db: DbSession):
    require_admin(user)
    rows = (await db.execute(select(EmailAction).where(EmailAction.organization_id == user.organization_id,
        EmailAction.purpose == "invite", EmailAction.consumed_at.is_(None),
        EmailAction.expires_at > datetime.now(timezone.utc)).order_by(EmailAction.created_at.desc()))).scalars().all()
    return [{"id": row.id, "email": row.email, "role": row.role, "expires_at": row.expires_at} for row in rows]


@router.delete("/invitations/{invitation_id}", status_code=204)
async def revoke(invitation_id: UUID, user: CurrentUser, db: DbSession):
    await lock_organization(db, user.organization_id)
    await db.refresh(user)
    action = (await db.execute(select(EmailAction).where(EmailAction.id == invitation_id,
        EmailAction.organization_id == user.organization_id, EmailAction.purpose == "invite")
        .with_for_update())).scalar_one_or_none()
    if not action:
        raise HTTPException(404, "Invitation not found")
    can_manage(user, action.role, action.role)
    action.consumed_at = datetime.now(timezone.utc)
    audit(db, user, "organization.invitation_revoked", action.id)


class AcceptRequest(BaseModel):
    token: str = Field(min_length=20, max_length=200)
    full_name: str = Field(min_length=1, max_length=200, pattern=r"\S")
    password: str = Field(min_length=8, max_length=72)
    privacy_notice_accepted: bool


@router.post("/accept-invitation", status_code=201)
async def accept(body: AcceptRequest, db: DbSession):
    if not body.privacy_notice_accepted:
        raise HTTPException(400, "Privacy notice must be accepted")
    action = await get_action(db, body.token, "invite")
    existing = (await db.execute(select(User).where(User.email == action.email))).scalar_one_or_none()
    if existing:
        raise HTTPException(409, "This email already has an account. Contact your administrator.")
    now = datetime.now(timezone.utc)
    user = User(email=action.email, full_name=body.full_name.strip(), hashed_password=hash_password(body.password),
        organization_id=action.organization_id, organization_role=action.role,
        email_verified_at=now, privacy_notice_accepted_at=now)
    db.add(user)
    action.consumed_at = now
    try:
        await db.flush()
    except IntegrityError as exc:
        raise HTTPException(409, "This email already has an account. Contact your administrator.") from exc
    audit(db, user, "organization.invitation_accepted", action.id)
    return {"message": "Invitation accepted. You can now sign in."}
