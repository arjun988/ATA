"""Organization collections and explicitly published, retained text versions."""
import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, ForeignKeyConstraint, Index, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class VaultCollection(Base):
    __tablename__ = "vault_collections"
    __table_args__ = (
        UniqueConstraint("id", "organization_id", name="uq_vault_collection_scope"),
        CheckConstraint("visibility IN ('private', 'restricted', 'organization')", name="ck_vault_visibility"),
        CheckConstraint("version >= 1", name="ck_vault_collection_version"),
        Index("ix_vault_collection_org", "organization_id", "owner_id", "archived_at"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"))
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    created_by_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    visibility: Mapped[str] = mapped_column(String(16))
    payload: Mapped[str] = mapped_column(Text)
    creation_fingerprint: Mapped[str] = mapped_column(String(64))
    version: Mapped[int] = mapped_column(Integer, default=1)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class VaultGrant(Base):
    __tablename__ = "vault_grants"
    __table_args__ = (
        ForeignKeyConstraint(["collection_id", "organization_id"], ["vault_collections.id", "vault_collections.organization_id"], ondelete="CASCADE"),
        CheckConstraint("role IN ('viewer', 'editor')", name="ck_vault_grant_role"),
        Index("ix_vault_grant_user", "organization_id", "user_id"),
    )
    collection_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    organization_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    role: Mapped[str] = mapped_column(String(16))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class VaultDocument(Base):
    __tablename__ = "vault_documents"
    __table_args__ = (
        ForeignKeyConstraint(["collection_id", "organization_id"], ["vault_collections.id", "vault_collections.organization_id"], ondelete="CASCADE"),
        UniqueConstraint("id", "collection_id", "organization_id", name="uq_vault_document_scope"),
        CheckConstraint("status IN ('published', 'withdrawn')", name="ck_vault_document_status"),
        CheckConstraint("version >= 1 AND current_version >= 1", name="ck_vault_document_version"),
        Index("ix_vault_document_scope", "organization_id", "collection_id", "status", "created_at"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    organization_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    collection_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    created_by_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    title: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), default="published")
    version: Mapped[int] = mapped_column(Integer, default=1)
    current_version: Mapped[int] = mapped_column(Integer, default=1)
    withdrawal: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class VaultVersion(Base):
    __tablename__ = "vault_versions"
    __table_args__ = (
        ForeignKeyConstraint(["document_id", "collection_id", "organization_id"],
            ["vault_documents.id", "vault_documents.collection_id", "vault_documents.organization_id"], ondelete="CASCADE"),
        UniqueConstraint("document_id", "number", name="uq_vault_version_number"),
        CheckConstraint("number >= 1", name="ck_vault_version_number"),
        Index("ix_vault_version_scope", "organization_id", "collection_id", "document_id"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    organization_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    collection_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    document_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    number: Mapped[int] = mapped_column(Integer)
    published_by_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    source_document_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("uploaded_documents.id", ondelete="SET NULL"))
    payload: Mapped[str] = mapped_column(Text)
    publication_fingerprint: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class VaultSearchIndex(Base):
    """Encrypted derived vectors. Scope is inherited exclusively through the version FK."""
    __tablename__ = "vault_search_indexes"
    version_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("vault_versions.id", ondelete="CASCADE"), primary_key=True)
    embedding_profile: Mapped[str] = mapped_column(String(120))
    chunk_profile: Mapped[str] = mapped_column(String(120))
    source_digest: Mapped[str] = mapped_column(String(64))
    payload: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
