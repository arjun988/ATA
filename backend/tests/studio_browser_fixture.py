"""Synthetic Studio browser data. Never run against a real organization database."""
import asyncio
from datetime import datetime, timezone
from uuid import uuid4
from sqlalchemy import select
from app.core.config import get_settings
from app.core.security import hash_password
from app.database.session import AsyncSessionLocal
from app.models.organization import Organization
from app.models.user import User
from app.models.case import Case
from app.schemas.drafting_studio import TemplateCreate, DraftCreate
from app.services import drafting_studio as studio


async def main():
    assert get_settings().database_url.rsplit("/", 1)[-1].startswith("ata_org_test_"), "Synthetic database required"
    async with AsyncSessionLocal() as db:
        if await db.scalar(select(User.id).where(User.email == "studio.owner@example.com")):
            print("Synthetic Studio fixture already exists"); return
        org = Organization(name="Studio validation firm"); db.add(org); await db.flush()
        user = User(email="studio.owner@example.com", full_name="Studio Fixture", organization_id=org.id,
            organization_role="super_admin", hashed_password=hash_password("Studio-browser-only-123!"),
            email_verified_at=datetime.now(timezone.utc), onboarding_completed=True, is_active=True)
        db.add(user); await db.flush()
        matter = Case(user_id=user.id, title="Synthetic Studio matter"); db.add(matter); await db.flush()
        template = await studio.create_template(db, user, TemplateCreate(id=uuid4(), content={
            "name": "Synthetic letter", "body_markdown": "# Synthetic working letter\n\nDear [RECIPIENT],\n\nThis is test wording only.\n\nन्याय और अधिकार. 😀\n\n- Review the date\n- Review the recipient",
            "style_notes": "Use clear headings. This is synthetic private style guidance."}))
        row = await studio.template(db, user, template["id"], manage=True)
        row.published_number = row.current_number; row.version += 1
        await studio.create_draft(db, user, matter.id, DraftCreate(id=uuid4(), template_id=row.id,
            template_revision=row.published_number, content={"title": "Synthetic saved letter", "instructions": "PRIVATE fixture instructions", "body_markdown": ""}))
        await db.commit(); print("Created synthetic organization, admin, matter, published template and private draft")


if __name__ == "__main__": asyncio.run(main())
