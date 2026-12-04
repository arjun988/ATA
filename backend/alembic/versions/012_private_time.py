"""Private time capture, with no approval or billing actions."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "012"
down_revision = "011"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("matter_time_entries",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("organization_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("case_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("cases.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("status", sa.String(16), nullable=False, server_default="draft"),
        sa.Column("work_date", sa.Date()),
        sa.Column("duration_minutes", sa.Integer()),
        sa.Column("billable", sa.Boolean()),
        sa.Column("narrative", sa.Text(), nullable=False),
        sa.Column("source_kind", sa.String(16)),
        sa.Column("source_id", postgresql.UUID(as_uuid=True)),
        sa.Column("source_snapshot", sa.Text()),
        sa.Column("creation_fingerprint", sa.String(64), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("status IN ('draft', 'discarded')", name="ck_time_entry_status"),
        sa.CheckConstraint("duration_minutes IS NULL OR duration_minutes BETWEEN 1 AND 1440", name="ck_time_entry_minutes"),
        sa.CheckConstraint("(source_kind IS NULL AND source_id IS NULL) OR (source_kind IS NOT NULL AND source_kind IN ('task', 'debrief') AND source_id IS NOT NULL)", name="ck_time_entry_source"))
    op.create_index("ix_time_entry_private_scope", "matter_time_entries", ["organization_id", "case_id", "user_id", "status"])


def downgrade():
    op.drop_table("matter_time_entries")
