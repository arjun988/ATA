"""Add organization collections and explicit publication snapshots; no backfill."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = "016"
down_revision = "015"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("vault_collections",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("organization_id", UUID(as_uuid=True), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("owner_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("created_by_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("visibility", sa.String(16), nullable=False),
        sa.Column("payload", sa.Text(), nullable=False),
        sa.Column("creation_fingerprint", sa.String(64), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("archived_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("id", "organization_id", name="uq_vault_collection_scope"),
        sa.CheckConstraint("visibility IN ('private', 'restricted', 'organization')", name="ck_vault_visibility"),
        sa.CheckConstraint("version >= 1", name="ck_vault_collection_version"))
    op.create_index("ix_vault_collection_org", "vault_collections", ["organization_id", "owner_id", "archived_at"])
    op.create_table("vault_grants",
        sa.Column("collection_id", UUID(as_uuid=True), primary_key=True),
        sa.Column("organization_id", UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("role", sa.String(16), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["collection_id", "organization_id"], ["vault_collections.id", "vault_collections.organization_id"], ondelete="CASCADE"),
        sa.CheckConstraint("role IN ('viewer', 'editor')", name="ck_vault_grant_role"))
    op.create_index("ix_vault_grant_user", "vault_grants", ["organization_id", "user_id"])
    op.create_table("vault_documents",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("organization_id", UUID(as_uuid=True), nullable=False),
        sa.Column("collection_id", UUID(as_uuid=True), nullable=False),
        sa.Column("created_by_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("status", sa.String(16), nullable=False, server_default="published"),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("current_version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("withdrawal", sa.Text()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["collection_id", "organization_id"], ["vault_collections.id", "vault_collections.organization_id"], ondelete="CASCADE"),
        sa.UniqueConstraint("id", "collection_id", "organization_id", name="uq_vault_document_scope"),
        sa.CheckConstraint("status IN ('published', 'withdrawn')", name="ck_vault_document_status"),
        sa.CheckConstraint("version >= 1 AND current_version >= 1", name="ck_vault_document_version"))
    op.create_index("ix_vault_document_scope", "vault_documents", ["organization_id", "collection_id", "status", "created_at"])
    op.create_table("vault_versions",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("organization_id", UUID(as_uuid=True), nullable=False),
        sa.Column("collection_id", UUID(as_uuid=True), nullable=False),
        sa.Column("document_id", UUID(as_uuid=True), nullable=False),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("published_by_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("source_document_id", UUID(as_uuid=True), sa.ForeignKey("uploaded_documents.id", ondelete="SET NULL")),
        sa.Column("payload", sa.Text(), nullable=False),
        sa.Column("publication_fingerprint", sa.String(64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["document_id", "collection_id", "organization_id"], ["vault_documents.id", "vault_documents.collection_id", "vault_documents.organization_id"], ondelete="CASCADE"),
        sa.UniqueConstraint("document_id", "number", name="uq_vault_version_number"),
        sa.CheckConstraint("number >= 1", name="ck_vault_version_number"))
    op.create_index("ix_vault_version_scope", "vault_versions", ["organization_id", "collection_id", "document_id"])


def downgrade():
    # Collection metadata and grants matter too: do not silently destroy even an empty library.
    if op.get_bind().scalar(sa.text("SELECT count(*) FROM vault_collections")):
        raise RuntimeError("Vault collections exist. Preserve/export Vault data before planning a downgrade.")
    op.drop_table("vault_versions")
    op.drop_table("vault_documents")
    op.drop_table("vault_grants")
    op.drop_table("vault_collections")
