"""Private recoverable diary drafts, scoped to user and matter."""
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql
from alembic import op

revision = "009"
down_revision = "008"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("matter_diary_drafts",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("organization_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("case_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("cases.id", ondelete="CASCADE"), nullable=False),
        sa.Column("payload", sa.Text(), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("user_id", "case_id", name="uq_diary_draft_user_case"))
    op.create_index("ix_matter_diary_drafts_case_id", "matter_diary_drafts", ["case_id"])
    op.create_index("ix_matter_diary_drafts_organization_id", "matter_diary_drafts", ["organization_id"])


def downgrade():
    op.drop_table("matter_diary_drafts")
