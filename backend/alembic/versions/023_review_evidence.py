"""Private evidence/event register and immutable revision history; no backfill."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = "023"
down_revision = "022"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("review_evidence",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("session_id", UUID(as_uuid=True), nullable=False),
        sa.Column("organization_id", UUID(as_uuid=True), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("creation_fingerprint", sa.Text(), nullable=False),
        sa.Column("origin_key", sa.Text()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["session_id", "organization_id"], ["review_sessions.id", "review_sessions.organization_id"], ondelete="CASCADE"),
        sa.UniqueConstraint("id", "organization_id", name="uq_review_evidence_scope"),
        sa.UniqueConstraint("session_id", "origin_key", name="uq_review_evidence_candidate"),
        sa.CheckConstraint("version >= 1", name="ck_review_evidence_version"))
    op.create_table("review_evidence_revisions",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("entry_id", UUID(as_uuid=True), nullable=False),
        sa.Column("organization_id", UUID(as_uuid=True), nullable=False),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("review_version", sa.Integer(), nullable=False),
        sa.Column("payload", sa.Text(), nullable=False),
        sa.Column("request_fingerprint", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["entry_id", "organization_id"], ["review_evidence.id", "review_evidence.organization_id"], ondelete="CASCADE"),
        sa.UniqueConstraint("entry_id", "number", name="uq_review_evidence_revision"),
        sa.CheckConstraint("number >= 1 AND review_version >= 1", name="ck_review_evidence_revision"))


def downgrade():
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM review_evidence)")):
        raise RuntimeError("Evidence history exists. Preserve it before downgrading.")
    op.drop_table("review_evidence_revisions")
    op.drop_table("review_evidence")
