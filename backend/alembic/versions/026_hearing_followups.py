"""Private, turn-scoped challenge requests. No changes to saved turns."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = "026"
down_revision = "025"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("hearing_followups",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("organization_id", UUID(as_uuid=True), nullable=False),
        sa.Column("session_id", UUID(as_uuid=True), nullable=False),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("state", sa.Text(), nullable=False),
        sa.Column("request_fingerprint", sa.Text(), nullable=False),
        sa.Column("payload", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["session_id", "organization_id"], ["hearing_sessions.id", "hearing_sessions.organization_id"], ondelete="CASCADE"),
        sa.CheckConstraint("number >= 1", name="ck_hearing_followup_number"),
        sa.CheckConstraint("state IN ('pending','ready','failed','dismissed','used')", name="ck_hearing_followup_state"))
    op.create_index("uq_hearing_active_followup", "hearing_followups", ["session_id", "number"],
                    unique=True, postgresql_where=sa.text("state IN ('pending','ready','failed')"))


def downgrade():
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM hearing_followups)")):
        raise RuntimeError("Preserve rehearsal follow-ups before downgrading.")
    op.drop_table("hearing_followups")
