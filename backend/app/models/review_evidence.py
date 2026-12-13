"""Private evidence register with immutable human-reviewed revisions."""
import uuid
from datetime import datetime
from sqlalchemy import CheckConstraint, DateTime, ForeignKeyConstraint, Integer, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column
from app.database.base import Base


class ReviewEvidence(Base):
    __tablename__ = "review_evidence"
    __table_args__ = (
        ForeignKeyConstraint(["session_id", "organization_id"], ["review_sessions.id", "review_sessions.organization_id"], ondelete="CASCADE"),
        UniqueConstraint("id", "organization_id", name="uq_review_evidence_scope"),
        UniqueConstraint("session_id", "origin_key", name="uq_review_evidence_candidate"),
        CheckConstraint("version >= 1", name="ck_review_evidence_version"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    session_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    organization_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    version: Mapped[int] = mapped_column(Integer, default=1)
    creation_fingerprint: Mapped[str] = mapped_column(Text)
    origin_key: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ReviewEvidenceRevision(Base):
    __tablename__ = "review_evidence_revisions"
    __table_args__ = (
        ForeignKeyConstraint(["entry_id", "organization_id"], ["review_evidence.id", "review_evidence.organization_id"], ondelete="CASCADE"),
        UniqueConstraint("entry_id", "number", name="uq_review_evidence_revision"),
        CheckConstraint("number >= 1 AND review_version >= 1", name="ck_review_evidence_revision"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    entry_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    organization_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    number: Mapped[int] = mapped_column(Integer)
    review_version: Mapped[int] = mapped_column(Integer)
    payload: Mapped[str] = mapped_column(Text)
    request_fingerprint: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
