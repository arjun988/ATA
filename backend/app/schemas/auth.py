from datetime import datetime
from typing import Literal, Optional
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field

from app.models.user import UserRole


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=1, max_length=200)
    preferred_language: str = "en"
    role: Literal["citizen", "student", "professional"] = "citizen"
    organization_name: str = Field(min_length=2, max_length=200, pattern=r"\S")
    privacy_notice_accepted: bool = True


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class RefreshRequest(BaseModel):
    refresh_token: str


class UserOut(BaseModel):
    id: UUID
    email: EmailStr
    full_name: str
    role: UserRole
    preferred_language: str
    onboarding_completed: bool
    voice_consent: bool
    training_consent: bool
    privacy_notice_accepted_at: Optional[datetime] = None
    organization_id: UUID
    organization_role: str
    email_verified_at: Optional[datetime] = None
    is_active: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class UserUpdate(BaseModel):
    full_name: Optional[str] = None
    preferred_language: Optional[str] = None
    onboarding_completed: Optional[bool] = None
    voice_consent: Optional[bool] = None
    training_consent: Optional[bool] = None
