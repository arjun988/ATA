"""Immutable manual Review Desk cell revisions. No backfill."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = "020"
down_revision = "019"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("review_cell_revisions",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("session_id", UUID(as_uuid=True), nullable=False),
        sa.Column("organization_id", UUID(as_uuid=True), nullable=False),
        sa.Column("source_id", UUID(as_uuid=True), sa.ForeignKey("review_sources.id", ondelete="CASCADE"), nullable=False),
        sa.Column("question_id", UUID(as_uuid=True), nullable=False),
        sa.Column("review_version", sa.Integer(), nullable=False),
        sa.Column("payload", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["session_id", "organization_id"], ["review_sessions.id", "review_sessions.organization_id"], ondelete="CASCADE"),
        sa.UniqueConstraint("session_id", "source_id", "question_id", "review_version", name="uq_review_cell_revision"),
        sa.CheckConstraint("review_version >= 1", name="ck_review_cell_version"))
    op.create_index("ix_review_cell_lookup", "review_cell_revisions", ["session_id", "source_id", "question_id", "review_version"])


def downgrade():
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM review_cell_revisions)")):
        raise RuntimeError("Review answers exist. Preserve data before planning a downgrade.")
    op.drop_table("review_cell_revisions")
