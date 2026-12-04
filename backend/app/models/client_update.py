"""Private client update drafts and immutable approvals; no delivery state."""
import uuid
from datetime import datetime
from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column
from app.database.base import Base


class MatterClientUpdate(Base):
    __tablename__ = "matter_client_updates"
    __table_args__ = (
        Index("ix_client_update_scope", "organization_id", "case_id", "user_id", "status"),
        CheckConstraint("status IN ('draft', 'discarded', 'approved', 'withdrawn')", name="ck_client_update_status"),
        CheckConstraint("status IN ('draft', 'discarded') OR (approved_at IS NOT NULL AND approved_version IS NOT NULL AND approval_snapshot IS NOT NULL)", name="ck_client_update_approval"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id"))
    case_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("cases.id", ondelete="CASCADE"))
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    status: Mapped[str] = mapped_column(String(16), default="draft")
    version: Mapped[int] = mapped_column(Integer, default=1)
    creation_fingerprint: Mapped[str] = mapped_column(String(64))
    payload: Mapped[str] = mapped_column(Text)
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    approved_version: Mapped[int | None] = mapped_column(Integer)
    approval_snapshot: Mapped[str | None] = mapped_column(Text)
    withdrawal_snapshot: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
