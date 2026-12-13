"""Add opt-in generation leases and immutable reviewer decisions."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = "022"
down_revision = "021"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("review_jobs", sa.Column("mode", sa.Text(), nullable=False, server_default="evidence"))
    op.create_check_constraint("ck_review_job_mode", "review_jobs", "mode IN ('evidence','generated')")
    op.drop_constraint("ck_review_job_item_state", "review_job_items", type_="check")
    op.create_check_constraint("ck_review_job_item_state", "review_job_items", "state IN ('queued','processing','prepared','failed')")
    op.add_column("review_job_items", sa.Column("lease_token", UUID(as_uuid=True)))
    op.add_column("review_job_items", sa.Column("lease_expires_at", sa.DateTime(timezone=True)))
    op.create_unique_constraint("uq_review_job_item_scope", "review_job_items", ["id", "organization_id"])
    op.create_table("review_decisions",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("item_id", UUID(as_uuid=True), nullable=False),
        sa.Column("organization_id", UUID(as_uuid=True), nullable=False),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("review_version", sa.Integer(), nullable=False),
        sa.Column("payload", sa.Text(), nullable=False),
        sa.Column("request_fingerprint", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["item_id", "organization_id"], ["review_job_items.id", "review_job_items.organization_id"], ondelete="CASCADE"),
        sa.UniqueConstraint("item_id", "number", name="uq_review_decision_number"),
        sa.CheckConstraint("number >= 1 AND review_version >= 1", name="ck_review_decision_version"))


def downgrade():
    bind = op.get_bind()
    if bind.scalar(sa.text("SELECT EXISTS (SELECT 1 FROM review_decisions) OR EXISTS (SELECT 1 FROM review_jobs WHERE mode = 'generated')")):
        raise RuntimeError("Generation/decision history exists; preserve it before downgrading.")
    op.drop_table("review_decisions")
    op.drop_constraint("uq_review_job_item_scope", "review_job_items", type_="unique")
    op.drop_column("review_job_items", "lease_expires_at")
    op.drop_column("review_job_items", "lease_token")
    op.drop_constraint("ck_review_job_item_state", "review_job_items", type_="check")
    op.create_check_constraint("ck_review_job_item_state", "review_job_items", "state IN ('queued','prepared','failed')")
    op.drop_constraint("ck_review_job_mode", "review_jobs", type_="check")
    op.drop_column("review_jobs", "mode")
