"""Private drafts and immutable approved content with correction history."""
import uuid
from datetime import date, datetime

from sqlalchemy import Boolean, CheckConstraint, Date, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class MatterTimeEntry(Base):
    __tablename__ = "matter_time_entries"
    __table_args__ = (
        Index("ix_time_entry_private_scope", "organization_id", "case_id", "user_id", "status"),
        Index("ix_time_history_scope", "organization_id", "case_id", "status", "approved_at"),
        UniqueConstraint("replaces_id", name="uq_time_replaces"),
        CheckConstraint("status IN ('draft', 'discarded', 'approved', 'voided', 'superseded')", name="ck_time_entry_status"),
        CheckConstraint("status IN ('draft', 'discarded') OR (approved_at IS NOT NULL AND approval_version IS NOT NULL AND approval_snapshot IS NOT NULL AND work_date IS NOT NULL AND duration_minutes IS NOT NULL AND billable IS NOT NULL)", name="ck_time_approval_complete"),
        CheckConstraint("duration_minutes IS NULL OR duration_minutes BETWEEN 1 AND 1440", name="ck_time_entry_minutes"),
        CheckConstraint("(source_kind IS NULL AND source_id IS NULL) OR (source_kind IS NOT NULL AND source_kind IN ('task', 'debrief') AND source_id IS NOT NULL)", name="ck_time_entry_source"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id"))
    case_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("cases.id", ondelete="CASCADE"))
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    status: Mapped[str] = mapped_column(String(16), default="draft")
    work_date: Mapped[date | None] = mapped_column(Date)
    duration_minutes: Mapped[int | None] = mapped_column(Integer)
    billable: Mapped[bool | None] = mapped_column(Boolean)
    narrative: Mapped[str] = mapped_column(Text)
    source_kind: Mapped[str | None] = mapped_column(String(16))
    source_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    source_snapshot: Mapped[str | None] = mapped_column(Text)
    creation_fingerprint: Mapped[str] = mapped_column(String(64))
    version: Mapped[int] = mapped_column(Integer, default=1)
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    approval_version: Mapped[int | None] = mapped_column(Integer)
    approval_snapshot: Mapped[str | None] = mapped_column(Text)
    invalidation_snapshot: Mapped[str | None] = mapped_column(Text)
    replaces_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("matter_time_entries.id", name="fk_time_replaces"))
    correction_reason: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
