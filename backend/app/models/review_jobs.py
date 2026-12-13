"""Durable private review runs; manual cell revisions are never updated by jobs."""
import uuid
from datetime import datetime
from sqlalchemy import CheckConstraint, DateTime, ForeignKey, ForeignKeyConstraint, Index, Integer, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column
from app.database.base import Base


class ReviewJob(Base):
    __tablename__ = "review_jobs"
    __table_args__ = (
        ForeignKeyConstraint(["session_id", "organization_id"], ["review_sessions.id", "review_sessions.organization_id"], ondelete="CASCADE"),
        UniqueConstraint("id", "organization_id", name="uq_review_job_scope"),
        CheckConstraint("state IN ('queued','running','prepared','failed','blocked','cancelled')", name="ck_review_job_state"),
        CheckConstraint("total >= 1 AND total <= 100 AND done >= 0 AND done <= total AND failed >= 0 AND failed <= done", name="ck_review_job_progress"),
        CheckConstraint("review_version >= 1", name="ck_review_job_version"),
        CheckConstraint("mode IN ('evidence','generated')", name="ck_review_job_mode"),
        Index("ix_review_job_queue", "state", "created_at"),
        Index("ix_review_job_session", "organization_id", "session_id", "created_at"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    session_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    organization_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    author_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    review_version: Mapped[int] = mapped_column(Integer)
    state: Mapped[str] = mapped_column(Text, default="queued")
    mode: Mapped[str] = mapped_column(Text, default="evidence", server_default="evidence")
    total: Mapped[int] = mapped_column(Integer)
    done: Mapped[int] = mapped_column(Integer, default=0)
    failed: Mapped[int] = mapped_column(Integer, default=0)
    scope: Mapped[str] = mapped_column(Text)
    request_fingerprint: Mapped[str] = mapped_column(Text)
    retry_of_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    error_code: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ReviewJobItem(Base):
    __tablename__ = "review_job_items"
    __table_args__ = (
        ForeignKeyConstraint(["job_id", "organization_id"], ["review_jobs.id", "review_jobs.organization_id"], ondelete="CASCADE"),
        UniqueConstraint("job_id", "source_id", "question_id", name="uq_review_job_pair"),
        CheckConstraint("state IN ('queued','processing','prepared','failed')", name="ck_review_job_item_state"),
        UniqueConstraint("id", "organization_id", name="uq_review_job_item_scope"),
        Index("ix_review_job_item_order", "job_id", "ordinal"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    job_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    organization_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    source_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("review_sources.id", ondelete="CASCADE"))
    question_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    ordinal: Mapped[int] = mapped_column(Integer)
    state: Mapped[str] = mapped_column(Text, default="queued")
    result: Mapped[str | None] = mapped_column(Text)
    error_code: Mapped[str | None] = mapped_column(Text)
    lease_token: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    lease_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ReviewDecision(Base):
    __tablename__ = "review_decisions"
    __table_args__ = (
        ForeignKeyConstraint(["item_id", "organization_id"], ["review_job_items.id", "review_job_items.organization_id"], ondelete="CASCADE"),
        UniqueConstraint("item_id", "number", name="uq_review_decision_number"),
        CheckConstraint("number >= 1 AND review_version >= 1", name="ck_review_decision_version"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    item_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    organization_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    number: Mapped[int] = mapped_column(Integer)
    review_version: Mapped[int] = mapped_column(Integer)
    payload: Mapped[str] = mapped_column(Text)
    request_fingerprint: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
