"""Explicit operator bootstrap for an existing organization's first super admin.

python -m app.scripts.organization_admin --email head@example.com --name "Organization"
This never creates an account, moves accounts, or grants cross-organization access.
"""
import argparse
import asyncio

from sqlalchemy import select

from app.api.organizations import lock_organization
from app.database.session import AsyncSessionLocal
from app.models.audit import AuditLog
from app.models.user import User


async def bootstrap(email, name):
    async with AsyncSessionLocal() as db:
        user = (await db.execute(select(User).where(User.email == email.strip().lower(),
            User.deleted_at.is_(None)))).scalar_one_or_none()
        if not user or not user.is_active or not user.email_verified_at:
            raise SystemExit("Choose an existing, active, verified account.")
        org = await lock_organization(db, user.organization_id)
        existing = (await db.execute(select(User.id).where(User.organization_id == org.id,
            User.organization_role == "super_admin", User.is_active.is_(True),
            User.deleted_at.is_(None)))).first()
        if existing:
            raise SystemExit("This organization already has a super admin. Use its organization controls.")
        user.organization_role = "super_admin"
        if name:
            org.name = name.strip()
        db.add(AuditLog(user_id=user.id, action="organization.bootstrap", resource_type="organization", resource_id=str(org.id)))
        await db.commit()
        print("Super admin assigned within the account's existing organization.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--email", required=True)
    parser.add_argument("--name")
    args = parser.parse_args()
    if args.name is not None and not 2 <= len(args.name.strip()) <= 200:
        parser.error("Organization name must be between 2 and 200 characters.")
    asyncio.run(bootstrap(args.email, args.name))
