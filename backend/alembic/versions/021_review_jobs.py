"""Add durable private Review Desk evidence-preparation jobs; no backfill."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = "021"
down_revision = "020"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("review_jobs",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("session_id", UUID(as_uuid=True), nullable=False),
        sa.Column("organization_id", UUID(as_uuid=True), nullable=False),
        sa.Column("author_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("review_version", sa.Integer(), nullable=False),
        sa.Column("state", sa.Text(), nullable=False, server_default="queued"),
        sa.Column("total", sa.Integer(), nullable=False),
        sa.Column("done", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("failed", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("scope", sa.Text(), nullable=False),
        sa.Column("request_fingerprint", sa.Text(), nullable=False),
        sa.Column("retry_of_id", UUID(as_uuid=True)),
        sa.Column("error_code", sa.Text()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["session_id", "organization_id"], ["review_sessions.id", "review_sessions.organization_id"], ondelete="CASCADE"),
        sa.UniqueConstraint("id", "organization_id", name="uq_review_job_scope"),
        sa.CheckConstraint("state IN ('queued','running','prepared','failed','blocked','cancelled')", name="ck_review_job_state"),
        sa.CheckConstraint("total >= 1 AND total <= 100 AND done >= 0 AND done <= total AND failed >= 0 AND failed <= done", name="ck_review_job_progress"),
        sa.CheckConstraint("review_version >= 1", name="ck_review_job_version"))
    op.create_index("ix_review_job_queue", "review_jobs", ["state", "created_at"])
    op.create_index("ix_review_job_session", "review_jobs", ["organization_id", "session_id", "created_at"])
    op.create_table("review_job_items",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("job_id", UUID(as_uuid=True), nullable=False),
        sa.Column("organization_id", UUID(as_uuid=True), nullable=False),
        sa.Column("source_id", UUID(as_uuid=True), sa.ForeignKey("review_sources.id", ondelete="CASCADE"), nullable=False),
        sa.Column("question_id", UUID(as_uuid=True), nullable=False),
        sa.Column("ordinal", sa.Integer(), nullable=False),
        sa.Column("state", sa.Text(), nullable=False, server_default="queued"),
        sa.Column("result", sa.Text()), sa.Column("error_code", sa.Text()),
        sa.ForeignKeyConstraint(["job_id", "organization_id"], ["review_jobs.id", "review_jobs.organization_id"], ondelete="CASCADE"),
        sa.UniqueConstraint("job_id", "source_id", "question_id", name="uq_review_job_pair"),
        sa.CheckConstraint("state IN ('queued','prepared','failed')", name="ck_review_job_item_state"))
    op.create_index("ix_review_job_item_order", "review_job_items", ["job_id", "ordinal"])


def downgrade():
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM review_jobs)")):
        raise RuntimeError("Review jobs exist. Preserve run history before a downgrade.")
    op.drop_table("review_job_items")
    op.drop_table("review_jobs")
