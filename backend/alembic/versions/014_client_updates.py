"""Private client email drafts and explicit approval, without delivery."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "014"
down_revision = "013"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("matter_client_updates",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("organization_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("case_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("cases.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("status", sa.String(16), nullable=False, server_default="draft"),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("creation_fingerprint", sa.String(64), nullable=False),
        sa.Column("payload", sa.Text(), nullable=False),
        sa.Column("approved_at", sa.DateTime(timezone=True)),
        sa.Column("approved_version", sa.Integer()),
        sa.Column("approval_snapshot", sa.Text()),
        sa.Column("withdrawal_snapshot", sa.Text()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("status IN ('draft', 'discarded', 'approved', 'withdrawn')", name="ck_client_update_status"),
        sa.CheckConstraint("status IN ('draft', 'discarded') OR (approved_at IS NOT NULL AND approved_version IS NOT NULL AND approval_snapshot IS NOT NULL)", name="ck_client_update_approval"))
    op.create_index("ix_client_update_scope", "matter_client_updates", ["organization_id", "case_id", "user_id", "status"])


def downgrade():
    if op.get_bind().scalar(sa.text("SELECT count(*) FROM matter_client_updates WHERE approval_snapshot IS NOT NULL")):
        raise RuntimeError("Client update approval history exists; preserve it before planning a downgrade.")
    op.drop_table("matter_client_updates")
