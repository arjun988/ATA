"""Explicit time approval and retained correction history."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "013"
down_revision = "012"
branch_labels = None
depends_on = None


def upgrade():
    op.drop_constraint("ck_time_entry_status", "matter_time_entries", type_="check")
    op.create_check_constraint("ck_time_entry_status", "matter_time_entries",
        "status IN ('draft', 'discarded', 'approved', 'voided', 'superseded')")
    op.add_column("matter_time_entries", sa.Column("approved_at", sa.DateTime(timezone=True)))
    op.add_column("matter_time_entries", sa.Column("approval_version", sa.Integer()))
    op.add_column("matter_time_entries", sa.Column("approval_snapshot", sa.Text()))
    op.add_column("matter_time_entries", sa.Column("invalidation_snapshot", sa.Text()))
    op.add_column("matter_time_entries", sa.Column("replaces_id", postgresql.UUID(as_uuid=True)))
    op.add_column("matter_time_entries", sa.Column("correction_reason", sa.Text()))
    op.create_foreign_key("fk_time_replaces", "matter_time_entries", "matter_time_entries", ["replaces_id"], ["id"])
    op.create_unique_constraint("uq_time_replaces", "matter_time_entries", ["replaces_id"])
    op.create_check_constraint("ck_time_approval_complete", "matter_time_entries",
        "status IN ('draft', 'discarded') OR (approved_at IS NOT NULL AND approval_version IS NOT NULL "
        "AND approval_snapshot IS NOT NULL AND work_date IS NOT NULL AND duration_minutes IS NOT NULL AND billable IS NOT NULL)")
    op.create_index("ix_time_history_scope", "matter_time_entries", ["organization_id", "case_id", "status", "approved_at"])


def downgrade():
    # Never silently destroy approved records to downgrade to draft-only storage.
    connection = op.get_bind()
    if connection.scalar(sa.text("SELECT count(*) FROM matter_time_entries WHERE approval_snapshot IS NOT NULL")):
        raise RuntimeError("Time approval history exists; export/preserve it before planning a downgrade.")
    op.drop_index("ix_time_history_scope", table_name="matter_time_entries")
    op.drop_constraint("ck_time_approval_complete", "matter_time_entries", type_="check")
    op.drop_constraint("uq_time_replaces", "matter_time_entries", type_="unique")
    op.drop_constraint("fk_time_replaces", "matter_time_entries", type_="foreignkey")
    for column in ["correction_reason", "replaces_id", "invalidation_snapshot", "approval_snapshot", "approval_version", "approved_at"]:
        op.drop_column("matter_time_entries", column)
    op.drop_constraint("ck_time_entry_status", "matter_time_entries", type_="check")
    op.create_check_constraint("ck_time_entry_status", "matter_time_entries", "status IN ('draft', 'discarded')")
