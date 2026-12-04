"""Organization roles and one-time email approval.

Existing accounts remain together with their current private/share ACLs intact.
No existing persona (including 'admin') grants organization administration.
"""
from uuid import UUID
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql
from alembic import op

revision = "007"
down_revision = "006"
branch_labels = None
depends_on = None

LEGACY_ORG = UUID("00000000-0000-4000-8000-000000000001")


def upgrade():
    op.create_table("organizations",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False))
    op.execute(sa.text("INSERT INTO organizations (id, name) VALUES (:id, :name)").bindparams(id=LEGACY_ORG, name="Existing workspace"))
    op.add_column("users", sa.Column("organization_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column("users", sa.Column("organization_role", sa.String(20), server_default="member", nullable=False))
    op.add_column("users", sa.Column("email_verified_at", sa.DateTime(timezone=True), nullable=True))
    op.execute(sa.text("UPDATE users SET organization_id = :id, email_verified_at = now()").bindparams(id=LEGACY_ORG))
    op.alter_column("users", "organization_id", nullable=False)
    op.create_foreign_key("fk_users_organization", "users", "organizations", ["organization_id"], ["id"])
    op.create_index("ix_users_organization_id", "users", ["organization_id"])
    op.create_check_constraint("ck_users_org_role", "users", "organization_role IN ('super_admin', 'admin', 'member')")
    op.create_table("email_actions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("token_hash", sa.String(64), unique=True, nullable=False),
        sa.Column("purpose", sa.String(20), nullable=False),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("organization_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("role", sa.String(20), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False))
    op.create_index("ix_email_actions_email", "email_actions", ["email"])


def downgrade():
    op.drop_table("email_actions")
    op.drop_constraint("ck_users_org_role", "users")
    op.drop_column("users", "email_verified_at")
    op.drop_column("users", "organization_role")
    op.drop_column("users", "organization_id")
    op.drop_table("organizations")
