"""Retain selected passages independently of hearing turn numbers and live sources."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = "025"
down_revision = "024"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("hearing_references",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("session_id", UUID(as_uuid=True), nullable=False),
        sa.Column("organization_id", UUID(as_uuid=True), nullable=False),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("payload", sa.Text(), nullable=False),
        sa.Column("request_fingerprint", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["session_id", "organization_id"], ["hearing_sessions.id", "hearing_sessions.organization_id"], ondelete="CASCADE"),
        sa.UniqueConstraint("session_id", "number", name="uq_hearing_reference"),
        sa.CheckConstraint("number >= 1", name="ck_hearing_reference_number"))


def downgrade():
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM hearing_references)")):
        raise RuntimeError("Hearing references exist. Preserve cited passages before downgrading.")
    op.drop_table("hearing_references")
