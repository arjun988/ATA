"""Explicit synthetic browser fixture; refuses any database without the test prefix."""
import asyncio
from datetime import datetime, timezone
from sqlalchemy import select
from app.core.config import get_settings
from app.core.security import hash_password
from app.database.session import AsyncSessionLocal
from app.models.organization import Organization
from app.models.user import User
from app.models.research import UploadedDocument
from app.services.crypto_at_rest import encrypt_bytes


async def main():
    assert get_settings().database_url.rsplit("/", 1)[-1].startswith("ata_org_test_"), "Test database required"
    async with AsyncSessionLocal() as db:
        if await db.scalar(select(User.id).where(User.email == "browser.owner@example.com")):
            print("Synthetic browser fixture already exists")
            return
        org, other = Organization(name="Vault Browser Fixture"), Organization(name="Separate Browser Fixture")
        db.add_all([org, other]); await db.flush()
        users = []
        for name in ("owner", "viewer", "other"):
            user = User(email=f"browser.{name}@example.com", full_name=f"Fixture {name.title()}",
                organization_id=other.id if name == "other" else org.id,
                organization_role="member" if name == "viewer" else "super_admin",
                hashed_password=hash_password("Vault-browser-only-123!"),
                email_verified_at=datetime.now(timezone.utc), onboarding_completed=True, is_active=True)
            users.append(user); db.add(user)
        await db.flush()
        db.add(UploadedDocument(user_id=users[0].id, filename="Browser notice fixture.txt", content_type="text/plain",
            storage_path="/synthetic/browser-fixture", extracted_text=encrypt_bytes(
                b"Synthetic reference only. Termination requires thirty days written notice. Payment is due within fifteen days.").decode(), analysis={}))
        await db.commit()
        print("Created three synthetic browser accounts and one private source")


if __name__ == "__main__":
    asyncio.run(main())
