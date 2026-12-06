"""Firm-owned templates and author-private, matter-linked drafting revisions."""
import uuid
from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, ForeignKeyConstraint, Index, Integer, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class StudioTemplate(Base):
    __tablename__ = "studio_templates"
    __table_args__ = (
        UniqueConstraint("id", "organization_id", name="uq_studio_template_scope"),
        CheckConstraint("version >= 1", name="ck_studio_template_version"),
        CheckConstraint("current_number >= 1 AND current_number <= version", name="ck_studio_template_current"),
        CheckConstraint("published_number IS NULL OR (published_number >= 1 AND published_number <= version)", name="ck_studio_template_publication"),
        Index("ix_studio_template_org", "organization_id", "archived", "created_at"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"))
    created_by_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    creation_fingerprint: Mapped[str] = mapped_column(Text)
    version: Mapped[int] = mapped_column(Integer, default=1)
    current_number: Mapped[int] = mapped_column(Integer, default=1)
    published_number: Mapped[int | None] = mapped_column(Integer)
    archived: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class StudioTemplateRevision(Base):
    __tablename__ = "studio_template_revisions"
    __table_args__ = (
        ForeignKeyConstraint(["template_id", "organization_id"], ["studio_templates.id", "studio_templates.organization_id"], ondelete="CASCADE"),
        UniqueConstraint("template_id", "number", name="uq_studio_template_revision"),
        CheckConstraint("number >= 1", name="ck_studio_template_revision"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    template_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    organization_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    number: Mapped[int] = mapped_column(Integer)
    author_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    payload: Mapped[str] = mapped_column(Text)
    request_fingerprint: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class StudioDraft(Base):
    __tablename__ = "studio_drafts"
    __table_args__ = (
        UniqueConstraint("id", "organization_id", name="uq_studio_draft_scope"),
        CheckConstraint("version >= 1", name="ck_studio_draft_version"),
        Index("ix_studio_draft_author_case", "organization_id", "author_id", "case_id", "archived"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"))
    case_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("cases.id", ondelete="CASCADE"))
    author_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    creation_fingerprint: Mapped[str] = mapped_column(Text)
    # Template provenance is retained inside encrypted revision content, not a live dependency.
    version: Mapped[int] = mapped_column(Integer, default=1)
    archived: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class StudioDraftRevision(Base):
    __tablename__ = "studio_draft_revisions"
    __table_args__ = (
        ForeignKeyConstraint(["draft_id", "organization_id"], ["studio_drafts.id", "studio_drafts.organization_id"], ondelete="CASCADE"),
        UniqueConstraint("draft_id", "number", name="uq_studio_draft_revision"),
        CheckConstraint("number >= 1", name="ck_studio_draft_revision"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    draft_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    organization_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    number: Mapped[int] = mapped_column(Integer)
    payload: Mapped[str] = mapped_column(Text)
    request_fingerprint: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
