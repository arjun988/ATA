"""Private hearing rehearsals and ordered, append-only practice turns."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = "024"
down_revision = "023"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("hearing_sessions",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("organization_id", UUID(as_uuid=True), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("case_id", UUID(as_uuid=True), sa.ForeignKey("cases.id", ondelete="CASCADE"), nullable=False),
        sa.Column("author_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("setup", sa.Text(), nullable=False),
        sa.Column("creation_fingerprint", sa.Text(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("id", "organization_id", name="uq_hearing_scope"),
        sa.CheckConstraint("version >= 1", name="ck_hearing_version"))
    op.create_index("ix_hearing_author_case", "hearing_sessions", ["organization_id", "author_id", "case_id", "updated_at"])
    op.create_table("hearing_turns",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("session_id", UUID(as_uuid=True), nullable=False),
        sa.Column("organization_id", UUID(as_uuid=True), nullable=False),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("payload", sa.Text(), nullable=False),
        sa.Column("request_fingerprint", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["session_id", "organization_id"], ["hearing_sessions.id", "hearing_sessions.organization_id"], ondelete="CASCADE"),
        sa.UniqueConstraint("session_id", "number", name="uq_hearing_turn"),
        sa.CheckConstraint("number >= 1", name="ck_hearing_turn_number"))


def downgrade():
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM hearing_sessions)")):
        raise RuntimeError("Hearing sessions exist. Preserve the private transcripts before downgrading.")
    op.drop_table("hearing_turns")
    op.drop_table("hearing_sessions")
