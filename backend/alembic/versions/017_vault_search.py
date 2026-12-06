"""Add encrypted derived Vault indexes; no indexing or publication backfill."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = "017"
down_revision = "016"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("vault_search_indexes",
        sa.Column("version_id", UUID(as_uuid=True), sa.ForeignKey("vault_versions.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("embedding_profile", sa.String(120), nullable=False),
        sa.Column("chunk_profile", sa.String(120), nullable=False),
        sa.Column("source_digest", sa.String(64), nullable=False),
        sa.Column("payload", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()))


def downgrade():
    if op.get_bind().scalar(sa.text("SELECT count(*) FROM vault_search_indexes")):
        raise RuntimeError("Vault search indexes exist. Preserve them before planning a downgrade.")
    op.drop_table("vault_search_indexes")
