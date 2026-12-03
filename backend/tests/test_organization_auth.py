"""Run only against the dedicated PostgreSQL test database (see organization setup docs)."""
import os
import re
from datetime import datetime, timedelta, timezone
from uuid import UUID

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api import auth, organizations, cases, matter
from app.database.session import get_db
from app.models.organization import EmailAction
from app.models.user import User
from app.models.matter import CaseShare
from app.services import email_approval
from app.core.security import create_refresh_token
from fastapi import FastAPI

TEST_URL = os.environ.get("ORG_TEST_DATABASE_URL", "")
pytestmark = pytest.mark.skipif(not TEST_URL, reason="Requires isolated ORG_TEST_DATABASE_URL")
PASSWORD = "Organization-test-123!"


@pytest_asyncio.fixture
async def setup(monkeypatch):
    assert TEST_URL.rsplit("/", 1)[-1].startswith("ata_org_test_"), "Refusing to modify a non-test database"
    engine = create_async_engine(TEST_URL)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with engine.begin() as conn:
        await conn.execute(text("TRUNCATE organizations CASCADE"))
    app = FastAPI()
    for router in (auth.router, organizations.router, cases.router, matter.router):
        app.include_router(router, prefix="/api")
    async def db_override():
        async with factory() as db:
            try:
                yield db
                await db.commit()
            except Exception:
                await db.rollback()
                raise
    app.dependency_overrides[get_db] = db_override
    emails = []
    monkeypatch.setattr(email_approval, "send_mail", lambda email, subject, content: emails.append((email, content)))
    async def allow(*args, **kwargs): return True
    monkeypatch.setattr(email_approval, "rate_limit", allow)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        yield client, emails, factory
    await engine.dispose()


def token(emails):
    return re.search(r"token=([A-Za-z0-9_-]+)", emails[-1][1]).group(1)


async def signup(client, email="head@example.com"):
    return await client.post("/api/auth/register", json={"email": email, "password": PASSWORD,
        "full_name": "Test Person", "organization_name": "Test Organization", "privacy_notice_accepted": True})


async def login(client, email):
    response = await client.post("/api/auth/login", json={"email": email, "password": PASSWORD})
    assert response.status_code == 200, response.text
    return response.json()


def headers(tokens): return {"Authorization": f"Bearer {tokens['access_token']}"}


async def owner(client, emails, email="head@example.com"):
    response = await signup(client, email)
    assert response.status_code == 201, response.text
    assert (await client.post("/api/auth/verify-email", json={"token": token(emails)})).status_code == 200
    return headers(await login(client, email))


async def invited(client, emails, head, email="member@example.com", role="member"):
    response = await client.post("/api/organization/invitations", headers=head, json={"email": email, "role": role})
    assert response.status_code == 201, response.text
    response = await client.post("/api/organization/accept-invitation", json={"token": token(emails),
        "full_name": "Invited Person", "password": PASSWORD, "privacy_notice_accepted": True})
    assert response.status_code == 201, response.text
    return headers(await login(client, email))


@pytest.mark.asyncio
async def test_registration_requires_verification_and_single_use(setup):
    client, emails, factory = setup
    result = await signup(client)
    assert result.status_code == 201 and "access_token" not in result.json()
    assert (await client.post("/api/auth/login", json={"email": "head@example.com", "password": PASSWORD})).status_code == 403
    raw = token(emails)
    async with factory() as db:
        action = (await db.execute(select(EmailAction))).scalar_one()
        assert action.token_hash != raw and len(action.token_hash) == 64
    assert (await client.post("/api/auth/verify-email", json={"token": raw})).status_code == 200
    assert (await client.post("/api/auth/verify-email", json={"token": raw})).status_code == 400
    me = await client.get("/api/auth/me", headers=headers(await login(client, "head@example.com")))
    assert me.json()["organization_role"] == "super_admin"


@pytest.mark.asyncio
async def test_public_registration_cannot_claim_legacy_admin(setup):
    client, _, _ = setup
    result = await client.post("/api/auth/register", json={"email": "evil@example.com", "password": PASSWORD,
        "full_name": "Attacker", "role": "admin", "organization_name": "Test"})
    assert result.status_code == 422


@pytest.mark.asyncio
async def test_expired_and_replaced_verification_links(setup):
    client, emails, factory = setup
    await signup(client)
    old = token(emails)
    assert (await client.post("/api/auth/resend-verification", json={"email": "HEAD@example.com"})).status_code == 200
    assert (await client.post("/api/auth/verify-email", json={"token": old})).status_code == 400
    current = token(emails)
    async with factory() as db:
        action = (await db.execute(select(EmailAction).where(EmailAction.token_hash == email_approval.digest(current)))).scalar_one()
        action.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        await db.commit()
    assert (await client.post("/api/auth/verify-email", json={"token": current})).status_code == 400


@pytest.mark.asyncio
async def test_rbac_and_organization_isolation(setup):
    client, emails, _ = setup
    head = await owner(client, emails)
    admin = await invited(client, emails, head, "admin@example.com", "admin")
    member = await invited(client, emails, head)
    other = await owner(client, emails, "other@example.com")
    member_me = (await client.get("/api/auth/me", headers=member)).json()
    head_me = (await client.get("/api/auth/me", headers=head)).json()
    other_me = (await client.get("/api/auth/me", headers=other)).json()
    assert member_me["organization_id"] == head_me["organization_id"] != other_me["organization_id"]
    assert (await client.get("/api/organization/members", headers=member)).status_code == 403
    assert len((await client.get("/api/organization/members", headers=other)).json()) == 1
    for actor, target, role, status in [(member, member_me, "admin", 403), (admin, head_me, "member", 403),
        (admin, member_me, "admin", 403), (other, member_me, "member", 404)]:
        response = await client.patch(f"/api/organization/members/{target['id']}", headers=actor, json={"role": role, "is_active": True})
        assert response.status_code == status, response.text
    assert (await client.post("/api/organization/invitations", headers=admin, json={"email": "bad@example.com", "role": "super_admin"})).status_code == 403
    assert (await client.patch("/api/organization", headers=admin, json={"name": "No"})).status_code == 403


@pytest.mark.asyncio
async def test_last_super_admin_protection_and_transfer(setup):
    client, emails, _ = setup
    head = await owner(client, emails)
    me = (await client.get("/api/auth/me", headers=head)).json()
    for role, active in [("member", True), ("super_admin", False)]:
        assert (await client.patch(f"/api/organization/members/{me['id']}", headers=head,
            json={"role": role, "is_active": active})).status_code == 409
    assert (await client.delete("/api/auth/me", headers=head)).status_code == 409
    second = await invited(client, emails, head, "second@example.com", "super_admin")
    assert (await client.patch(f"/api/organization/members/{me['id']}", headers=second,
        json={"role": "member", "is_active": True})).status_code == 200
    assert (await client.get("/api/organization/members", headers=head)).status_code == 403


@pytest.mark.asyncio
async def test_suspension_blocks_access_login_refresh(setup):
    client, emails, _ = setup
    head = await owner(client, emails)
    member = await invited(client, emails, head)
    tokens = await login(client, "member@example.com")
    me = (await client.get("/api/auth/me", headers=member)).json()
    assert (await client.patch(f"/api/organization/members/{me['id']}", headers=head,
        json={"role": "member", "is_active": False})).status_code == 200
    assert (await client.get("/api/auth/me", headers=member)).status_code == 401
    assert (await client.post("/api/auth/login", json={"email": me["email"], "password": PASSWORD})).status_code == 403
    assert (await client.post("/api/auth/refresh", json={"refresh_token": tokens["refresh_token"]})).status_code == 403


@pytest.mark.asyncio
async def test_revoked_invitation_and_single_use_acceptance(setup):
    client, emails, _ = setup
    head = await owner(client, emails)
    await client.post("/api/organization/invitations", headers=head, json={"email": "invite@example.com", "role": "member"})
    raw = token(emails)
    invitations = (await client.get("/api/organization/invitations", headers=head)).json()
    other = await owner(client, emails, "other@example.com")
    path = f"/api/organization/invitations/{invitations[0]['id']}"
    assert (await client.delete(path, headers=other)).status_code == 404
    assert (await client.delete(path, headers=head)).status_code == 204
    body = {"token": raw, "full_name": "Invited", "password": PASSWORD, "privacy_notice_accepted": True}
    assert (await client.post("/api/organization/accept-invitation", json=body)).status_code == 400
    await invited(client, emails, head)
    body["token"] = token(emails)
    assert (await client.post("/api/organization/accept-invitation", json=body)).status_code == 400


@pytest.mark.asyncio
async def test_mail_failure_rolls_back_registration(setup, monkeypatch):
    client, _, factory = setup
    def failed(*args): raise OSError("SMTP unavailable")
    monkeypatch.setattr(email_approval, "send_mail", failed)
    assert (await signup(client)).status_code == 503
    async with factory() as db:
        assert (await db.execute(select(User))).scalars().all() == []


@pytest.mark.asyncio
async def test_malformed_refresh_subject_returns_401(setup):
    client, _, _ = setup
    response = await client.post("/api/auth/refresh", json={"refresh_token": create_refresh_token("not-a-uuid")})
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_private_matters_and_cross_org_shares(setup):
    client, emails, factory = setup
    head = await owner(client, emails)
    member = await invited(client, emails, head)
    other = await owner(client, emails, "other@example.com")
    result = await client.post("/api/cases", headers=member, json={"title": "Private matter"})
    assert result.status_code == 201, result.text
    case_id = result.json()["id"]
    assert (await client.get(f"/api/cases/{case_id}", headers=head)).status_code == 404
    assert (await client.get(f"/api/cases/{case_id}", headers=other)).status_code == 404
    shared = await client.post(f"/api/cases/{case_id}/shares", headers=member,
        json={"email": "head@example.com", "role": "viewer"})
    assert shared.status_code == 201, shared.text
    assert (await client.get(f"/api/cases/{case_id}", headers=head)).status_code == 200
    assert (await client.post(f"/api/cases/{case_id}/shares", headers=member,
        json={"email": "other@example.com", "role": "viewer"})).status_code == 404
    other_me = (await client.get("/api/auth/me", headers=other)).json()
    # A stale/corrupt cross-tenant share must not bypass the organization boundary.
    async with factory() as db:
        member_me = (await client.get("/api/auth/me", headers=member)).json()
        db.add(CaseShare(case_id=UUID(case_id), grantee_user_id=UUID(other_me["id"]),
            role="viewer"))
        await db.commit()
    assert (await client.get(f"/api/cases/{case_id}", headers=other)).status_code == 404
    assert (await client.get("/api/cases", headers=other)).json() == []


@pytest.mark.asyncio
async def test_email_rate_limit_and_resend_privacy(setup, monkeypatch):
    client, emails, _ = setup
    result = await client.post("/api/auth/resend-verification", json={"email": "missing@example.com"})
    assert result.status_code == 200 and len(emails) == 0
    async def deny(*args, **kwargs): return False
    monkeypatch.setattr(email_approval, "rate_limit", deny)
    assert (await signup(client)).status_code == 429


@pytest.mark.asyncio
async def test_existing_accounts_cannot_be_reassigned_by_invitation(setup):
    client, emails, _ = setup
    head = await owner(client, emails)
    other = await owner(client, emails, "other@example.com")
    before = (await client.get("/api/auth/me", headers=other)).json()
    result = await client.post("/api/organization/invitations", headers=head,
        json={"email": "other@example.com", "role": "super_admin"})
    assert result.status_code == 409
    assert (await client.get("/api/auth/me", headers=other)).json()["organization_id"] == before["organization_id"]
