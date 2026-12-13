from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.api.deps import CurrentUser, DbSession
from app.core.security import (
    create_access_token,
    create_refresh_token,
    hash_password,
    safe_decode,
    verify_password,
)
from app.models.audit import AuditLog
from app.models.user import User, UserRole
from app.models.organization import Organization
from app.services.email_approval import issue_email, get_action, email_throttle
from pydantic import BaseModel, EmailStr, Field
from app.schemas.auth import (
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    TokenResponse,
    UserOut,
    UserUpdate,
)

router = APIRouter(prefix="/auth", tags=["auth"])


def check_sign_in(user):
    if not user.is_active:
        raise HTTPException(403, "Your organization access has been suspended. Contact your administrator.")
    if not user.email_verified_at:
        raise HTTPException(403, "Verify your email before signing in.")


class EmailRequest(BaseModel):
    email: EmailStr


class VerifyRequest(BaseModel):
    token: str = Field(min_length=20, max_length=200)


@router.post("/verify-email")
async def verify_email(body: VerifyRequest, db: DbSession):
    action = await get_action(db, body.token, "verify")
    user = (await db.execute(select(User).where(User.email == action.email,
        User.organization_id == action.organization_id, User.deleted_at.is_(None)))).scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(400, "Account unavailable")
    user.email_verified_at = datetime.now(timezone.utc)
    action.consumed_at = user.email_verified_at
    db.add(AuditLog(user_id=user.id, action="user.email_verified", resource_type="user", resource_id=str(user.id)))
    return {"message": "Email verified. You can now sign in."}


@router.post("/resend-verification")
async def resend_verification(body: EmailRequest, db: DbSession):
    user = (await db.execute(select(User).where(User.email == body.email.lower(),
        User.deleted_at.is_(None)))).scalar_one_or_none()
    if user and user.is_active and not user.email_verified_at:
        await issue_email(db, email=user.email, organization_id=user.organization_id, purpose="verify")
    else:
        await email_throttle(body.email.lower())
    return {"message": "If this account needs verification, an email has been sent."}


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(body: RegisterRequest, db: DbSession):
    existing = await db.execute(select(User).where(User.email == body.email.lower()))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Email already registered")
    if not body.privacy_notice_accepted:
        raise HTTPException(status_code=400, detail="Privacy notice must be accepted")

    organization = Organization(name=body.organization_name.strip())
    db.add(organization)
    await db.flush()
    user = User(
        organization_id=organization.id,
        organization_role="super_admin",
        email=body.email.lower(),
        hashed_password=hash_password(body.password),
        full_name=body.full_name,
        preferred_language=body.preferred_language,
        role=UserRole(body.role),
        privacy_notice_accepted_at=datetime.now(timezone.utc),
    )
    db.add(user)
    try:
        await db.flush()
    except IntegrityError as exc:
        raise HTTPException(409, "This email already has an account.") from exc
    db.add(AuditLog(user_id=user.id, action="user.register", resource_type="user", resource_id=str(user.id)))
    await issue_email(db, email=user.email, organization_id=user.organization_id, purpose="verify")
    return {"message": "Check your email to verify your account before signing in."}


@router.post("/login", response_model=TokenResponse)
async def login(body: LoginRequest, db: DbSession) -> TokenResponse:
    result = await db.execute(
        select(User).where(User.email == body.email.lower(), User.deleted_at.is_(None))
    )
    user = result.scalar_one_or_none()
    if not user or not verify_password(body.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    check_sign_in(user)
    db.add(AuditLog(user_id=user.id, action="user.login", resource_type="user", resource_id=str(user.id)))
    return TokenResponse(
        access_token=create_access_token(str(user.id), user.role.value),
        refresh_token=create_refresh_token(str(user.id)),
    )


@router.post("/refresh", response_model=TokenResponse)
async def refresh(body: RefreshRequest, db: DbSession) -> TokenResponse:
    payload = safe_decode(body.refresh_token)
    if not payload or payload.get("type") != "refresh":
        raise HTTPException(status_code=401, detail="Invalid refresh token")
    from uuid import UUID

    try:
        subject = UUID(payload["sub"])
    except (ValueError, KeyError, TypeError):
        raise HTTPException(401, "Invalid refresh token")
    result = await db.execute(select(User).where(User.id == subject, User.deleted_at.is_(None)))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    check_sign_in(user)
    return TokenResponse(
        access_token=create_access_token(str(user.id), user.role.value),
        refresh_token=create_refresh_token(str(user.id)),
    )


@router.get("/me", response_model=UserOut)
async def me(user: CurrentUser) -> User:
    return user


@router.patch("/me", response_model=UserOut)
async def update_me(body: UserUpdate, user: CurrentUser, db: DbSession) -> User:
    data = body.model_dump(exclude_unset=True)
    prev_train = user.training_consent
    for k, v in data.items():
        setattr(user, k, v)
    if "training_consent" in data and data["training_consent"] != prev_train:
        db.add(
            AuditLog(
                user_id=user.id,
                action="privacy.training_consent",
                resource_type="user",
                resource_id=str(user.id),
                meta={"training_consent": bool(data["training_consent"])},
            )
        )
    await db.flush()
    return user


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
async def delete_me(user: CurrentUser, db: DbSession) -> None:
    """Hard-delete user data on request (privacy)."""
    from app.api.organizations import protect_last_super_admin, lock_organization
    await lock_organization(db, user.organization_id)
    await db.refresh(user)
    await protect_last_super_admin(db, user)
    from app.models.vault import VaultCollection
    if await db.scalar(select(VaultCollection.id).where(VaultCollection.owner_id == user.id).limit(1)):
        raise HTTPException(409, "Transfer ownership of your Vault collections, including archived collections, before deleting your account.")
    from sqlalchemy import delete
    from app.models.conversation import Conversation, Message
    from app.models.learning import LearningProgress, QuizAttempt
    from app.models.case import Case
    from app.models.research import ResearchNote, UploadedDocument
    from app.models.voice import VoiceSession

    conv_ids = (
        await db.execute(select(Conversation.id).where(Conversation.user_id == user.id))
    ).scalars().all()
    if conv_ids:
        await db.execute(delete(Message).where(Message.conversation_id.in_(conv_ids)))
        await db.execute(delete(Conversation).where(Conversation.user_id == user.id))
    await db.execute(delete(LearningProgress).where(LearningProgress.user_id == user.id))
    await db.execute(delete(QuizAttempt).where(QuizAttempt.user_id == user.id))
    await db.execute(delete(ResearchNote).where(ResearchNote.user_id == user.id))
    await db.execute(delete(UploadedDocument).where(UploadedDocument.user_id == user.id))
    await db.execute(delete(Case).where(Case.user_id == user.id))
    await db.execute(delete(VoiceSession).where(VoiceSession.user_id == user.id))
    db.add(AuditLog(user_id=user.id, action="user.delete", resource_type="user", resource_id=str(user.id)))
    await db.delete(user)
