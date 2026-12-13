"""Add manual Drafting Studio templates and private revisions. No backfill."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = "018"
down_revision = "017"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("studio_templates",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("organization_id", UUID(as_uuid=True), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("created_by_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("creation_fingerprint", sa.Text(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("current_number", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("published_number", sa.Integer()),
        sa.Column("archived", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("id", "organization_id", name="uq_studio_template_scope"),
        sa.CheckConstraint("version >= 1", name="ck_studio_template_version"),
        sa.CheckConstraint("current_number >= 1 AND current_number <= version", name="ck_studio_template_current"),
        sa.CheckConstraint("published_number IS NULL OR (published_number >= 1 AND published_number <= version)", name="ck_studio_template_publication"))
    op.create_index("ix_studio_template_org", "studio_templates", ["organization_id", "archived", "created_at"])
    op.create_table("studio_template_revisions",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("template_id", UUID(as_uuid=True), nullable=False),
        sa.Column("organization_id", UUID(as_uuid=True), nullable=False),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("author_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("payload", sa.Text(), nullable=False),
        sa.Column("request_fingerprint", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["template_id", "organization_id"], ["studio_templates.id", "studio_templates.organization_id"], ondelete="CASCADE"),
        sa.UniqueConstraint("template_id", "number", name="uq_studio_template_revision"),
        sa.CheckConstraint("number >= 1", name="ck_studio_template_revision"))
    op.create_table("studio_drafts",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("organization_id", UUID(as_uuid=True), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("case_id", UUID(as_uuid=True), sa.ForeignKey("cases.id", ondelete="CASCADE"), nullable=False),
        sa.Column("author_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("creation_fingerprint", sa.Text(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("archived", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("id", "organization_id", name="uq_studio_draft_scope"),
        sa.CheckConstraint("version >= 1", name="ck_studio_draft_version"))
    op.create_index("ix_studio_draft_author_case", "studio_drafts", ["organization_id", "author_id", "case_id", "archived"])
    op.create_table("studio_draft_revisions",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("draft_id", UUID(as_uuid=True), nullable=False),
        sa.Column("organization_id", UUID(as_uuid=True), nullable=False),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("payload", sa.Text(), nullable=False),
        sa.Column("request_fingerprint", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["draft_id", "organization_id"], ["studio_drafts.id", "studio_drafts.organization_id"], ondelete="CASCADE"),
        sa.UniqueConstraint("draft_id", "number", name="uq_studio_draft_revision"),
        sa.CheckConstraint("number >= 1", name="ck_studio_draft_revision"))


def downgrade():
    for table in ("studio_templates", "studio_drafts"):
        if op.get_bind().scalar(sa.text(f"SELECT EXISTS (SELECT 1 FROM {table})")):
            raise RuntimeError("Drafting Studio records exist. Preserve data before planning a downgrade.")
    op.drop_table("studio_draft_revisions")
    op.drop_table("studio_drafts")
    op.drop_table("studio_template_revisions")
    op.drop_table("studio_templates")
