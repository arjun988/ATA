"""Matter-scoped rehearsals. The setup freezes the actual questions at creation."""
from datetime import datetime
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, ForeignKeyConstraint, Index, Text, UniqueConstraint, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class HearingSession(Base):
    __tablename__ = "hearing_sessions"
    __table_args__ = (
        UniqueConstraint("id", "organization_id", name="uq_hearing_scope"),
        CheckConstraint("version >= 1", name="ck_hearing_version"),
        Index("ix_hearing_author_case", "organization_id", "author_id", "case_id", "updated_at"),
    )
    id: Mapped[UUID] = mapped_column(primary_key=True)
    organization_id: Mapped[UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"))
    case_id: Mapped[UUID] = mapped_column(ForeignKey("cases.id", ondelete="CASCADE"))
    author_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    setup: Mapped[str] = mapped_column(Text)
    creation_fingerprint: Mapped[str] = mapped_column(Text)
    version: Mapped[int] = mapped_column(default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class HearingReference(Base):
    __tablename__ = "hearing_references"
    __table_args__ = (
        ForeignKeyConstraint(["session_id", "organization_id"], ["hearing_sessions.id", "hearing_sessions.organization_id"], ondelete="CASCADE"),
        UniqueConstraint("session_id", "number", name="uq_hearing_reference"),
        CheckConstraint("number >= 1", name="ck_hearing_reference_number"),
    )
    id: Mapped[UUID] = mapped_column(primary_key=True)
    session_id: Mapped[UUID]
    organization_id: Mapped[UUID]
    number: Mapped[int]
    payload: Mapped[str] = mapped_column(Text)
    request_fingerprint: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class HearingFollowup(Base):
    __tablename__ = "hearing_followups"
    __table_args__ = (
        ForeignKeyConstraint(["session_id", "organization_id"], ["hearing_sessions.id", "hearing_sessions.organization_id"], ondelete="CASCADE"),
        CheckConstraint("number >= 1", name="ck_hearing_followup_number"),
        CheckConstraint("state IN ('pending','ready','failed','dismissed','used')", name="ck_hearing_followup_state"),
        Index("uq_hearing_active_followup", "session_id", "number", unique=True,
              postgresql_where=text("state IN ('pending','ready','failed')")),
    )
    id: Mapped[UUID] = mapped_column(primary_key=True)
    organization_id: Mapped[UUID]
    session_id: Mapped[UUID]
    number: Mapped[int]
    state: Mapped[str] = mapped_column(Text)
    request_fingerprint: Mapped[str] = mapped_column(Text)
    payload: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class HearingTurn(Base):
    __tablename__ = "hearing_turns"
    __table_args__ = (
        ForeignKeyConstraint(["session_id", "organization_id"], ["hearing_sessions.id", "hearing_sessions.organization_id"], ondelete="CASCADE"),
        UniqueConstraint("session_id", "number", name="uq_hearing_turn"),
        CheckConstraint("number >= 1", name="ck_hearing_turn_number"),
    )
    id: Mapped[UUID] = mapped_column(primary_key=True)
    session_id: Mapped[UUID]
    organization_id: Mapped[UUID]
    number: Mapped[int]
    payload: Mapped[str] = mapped_column(Text)
    request_fingerprint: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
