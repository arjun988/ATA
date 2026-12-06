"""HTTP-contract regressions on a disposable, migrated PostgreSQL database."""
import asyncio
import json
import os
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from uuid import UUID, uuid4

import httpx
import pytest
import pytest_asyncio
from fastapi import FastAPI
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api import auth, cases, diary, diary_drafts, diary_debriefs, tasks, time_entries, time_history, client_updates, court_tracking
from app.core.security import create_access_token, hash_password
from app.database.session import get_db
from app.models.organization import Organization
from app.models.user import User
from app.models.case import Case, CaseFolder
from app.models.matter import CaseShare
from app.models.time_entry import MatterTimeEntry
from app.models.client_update import MatterClientUpdate
from app.models.audit import AuditLog
from app.services.diary_debrief import DebriefSuggestions
from app.services.client_updates import UpdateUnavailable

URL = os.environ.get("ORG_TEST_DATABASE_URL", "")
pytestmark = pytest.mark.skipif(not URL, reason="Requires isolated ORG_TEST_DATABASE_URL")
PASSWORD_HASH = hash_password("Cockpit-test-only-123!")


@pytest_asyncio.fixture
async def cockpit(monkeypatch):
    assert URL.rsplit("/", 1)[-1].startswith("ata_org_test_"), "Refusing non-test database"
    engine = create_async_engine(URL)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with engine.begin() as conn:
        await conn.execute(text("TRUNCATE organizations CASCADE"))
    async with factory() as db:
        org, other_org = Organization(name="Regression firm"), Organization(name="Other firm")
        db.add_all([org, other_org]); await db.flush()
        users = {}
        for name in ("owner", "editor", "viewer", "folder", "stranger", "other", "inactive", "unverified"):
            users[name] = User(id=uuid4(), email=f"{name}@example.com", full_name=name, hashed_password=PASSWORD_HASH,
                organization_id=other_org.id if name == "other" else org.id,
                organization_role="super_admin" if name in ("stranger", "other") else "member",
                is_active=name != "inactive", email_verified_at=None if name == "unverified" else datetime.now(timezone.utc))
        db.add_all(users.values()); await db.flush()
        case = Case(id=uuid4(), user_id=users["owner"].id, title="Regression matter")
        second = Case(id=uuid4(), user_id=users["owner"].id, title="Another matter")
        db.add_all([case, second]); await db.flush()
        folder = CaseFolder(case_id=case.id, user_id=users["owner"].id, name="Shared folder")
        db.add(folder); await db.flush()
        db.add_all([CaseShare(case_id=case.id, grantee_user_id=users[name].id, role=role,
            folder_id=folder.id if name == "folder" else None) for name, role in (("editor", "editor"), ("viewer", "viewer"), ("folder", "editor"))])
        await db.commit()
        ids = {name: str(user.id) for name, user in users.items()}
        tokens = {name: {"Authorization": "Bearer " + create_access_token(str(user.id), user.role)} for name, user in users.items()}
    app = FastAPI()
    for module in (auth, cases, diary, diary_drafts, diary_debriefs, tasks, time_entries, time_history, client_updates, court_tracking):
        app.include_router(module.router, prefix="/api")
    async def database():
        async with factory() as db:
            try:
                yield db
                await db.commit()
            except Exception:
                await db.rollback(); raise
    app.dependency_overrides[get_db] = database
    async def allow(*args, **kwargs): return True
    monkeypatch.setattr(diary_debriefs, "rate_limit", allow)
    monkeypatch.setattr(client_updates, "rate_limit", allow)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        async def request(method, path, body=None, actor="owner", status=200):
            response = await client.request(method, f"/api/cases/{case.id}{path}", json=body, headers=tokens[actor])
            assert response.status_code == status, f"{method} {path}: {response.status_code} {response.text}"
            return response.json() if response.content else None
        yield SimpleNamespace(request=request, client=client, tokens=tokens, ids=ids, factory=factory, case=str(case.id), second=str(second.id), monkeypatch=monkeypatch)
    await engine.dispose()


@pytest.mark.parametrize("path", ["/diary", "/tasks", "/time-records", "/client-updates/history", "/court-tracking", "/court-tracking/observations"])
async def test_shared_read_boundaries(cockpit, path):
    h = cockpit
    for actor in ("owner", "editor", "viewer"):
        await h.request("GET", path, actor=actor)
    for actor in ("folder", "stranger", "other", "inactive", "unverified"):
        response = await h.client.get(f"/api/cases/{h.case}{path}", headers=h.tokens[actor])
        assert response.status_code in (401, 403, 404), (path, actor, response.text)
    assert (await h.client.get(f"/api/cases/{h.case}{path}")).status_code == 401


@pytest.mark.parametrize("path", ["/diary-draft", "/time-drafts", "/time-drafts/sources", "/client-updates/drafts", "/client-updates/sources"])
async def test_private_read_boundaries(cockpit, path):
    for actor in ("owner", "editor"):
        await cockpit.request("GET", path, actor=actor)
    for actor in ("viewer", "folder", "stranger", "other"):
        response = await cockpit.client.get(f"/api/cases/{cockpit.case}{path}", headers=cockpit.tokens[actor])
        assert response.status_code in (403, 404), (actor, response.text)


async def diary_entry(h):
    return await h.request("POST", "/diary", {"entry_id": str(uuid4()), "entry_date": "2026-12-04", "title": "Client conference",
        "body": "Reviewed the documents. Send documents to counsel next week."}, status=201)


async def approved_debrief(h):
    entry = await diary_entry(h)
    async def fake(_):
        return DebriefSuggestions.model_validate({"summary": {"text": "Reviewed documents.", "source_quote": "Reviewed the documents."},
            "facts": [], "issues": [], "decisions": [], "follow_ups": [{"text": "Send documents to counsel next week.",
                "source_quote": "Send documents to counsel next week.", "owner_hint": "counsel", "deadline_hint": "next week"}], "open_questions": []})
    h.monkeypatch.setattr(diary_debriefs, "generate_debrief", fake)
    base = f"/diary/{entry['id']}/debrief"
    review = await h.request("POST", base, {"version": entry["version"]})
    await h.request("POST", f"{base}/{review['id']}/approve", {"version": review["version"], "acknowledged": True})
    source = (await h.request("GET", "/time-drafts/sources?kind=debrief"))["items"][0]
    return entry, review, source


async def test_diary_recovery_conflicts_and_publication(cockpit):
    h = cockpit
    value = {"entry_id": str(uuid4()), "entry_date": "2026-12-04", "title": "Private", "body": "Private draft text"}
    saved = await h.request("PUT", "/diary-draft", {"version": 0, "draft": value})
    assert (await h.request("GET", "/diary-draft", actor="editor"))["draft"] is None
    assert (await h.request("PUT", "/diary-draft", {"version": 0, "draft": value}))["version"] == saved["version"]
    await h.request("PUT", "/diary-draft", {"version": 0, "draft": {**value, "body": "stale overwrite"}}, status=409)
    cleared = await h.request("DELETE", f"/diary-draft?version={saved['version']}")
    await h.request("PUT", "/diary-draft", {"version": saved["version"], "draft": value}, status=409)
    assert cleared["draft"] is None
    entry, review, source = await approved_debrief(h)
    base = f"/diary/{entry['id']}/debrief"
    await h.request("GET", f"{base}/{review['id']}", actor="editor", status=404)
    again = await h.request("POST", f"{base}/{review['id']}/approve", {"version": review["version"], "acknowledged": True})
    assert again["already_published"] is True
    published = await h.request("GET", f"/diary/{entry['id']}", actor="viewer")
    assert published["body"].count("Reviewed debrief") == 1
    assert (await h.request("GET", f"{base}/history", actor="viewer"))["total"] == 1


async def test_task_assignment_source_dedup_and_stale_updates(cockpit):
    h = cockpit
    _, review, _ = await approved_debrief(h)
    value = {"task_id": str(uuid4()), "title": "Send documents", "description": "Synthetic task", "assignee_id": h.ids["editor"],
        "source_review_id": review["id"], "source_item_id": "follow_ups-0"}
    task = await h.request("POST", "/tasks", value, status=201)
    duplicate = await h.request("POST", "/tasks", value, status=201)
    assert duplicate["id"] == task["id"]
    await h.request("POST", "/tasks", {**value, "task_id": str(uuid4())}, status=409)
    await h.request("POST", "/tasks", {"title": "Invalid assignment", "assignee_id": h.ids["other"]}, status=422)
    await h.request("POST", "/tasks", {"title": "No viewer assignment", "assignee_id": h.ids["viewer"]}, status=422)
    update = {"version": task["version"], "title": "Send documents", "description": "Completed", "assignee_id": h.ids["editor"], "status": "done"}
    done = await h.request("PATCH", f"/tasks/{task['id']}", update, actor="editor")
    assert done["status"] == "done" and done["completed_at"]
    await h.request("PATCH", f"/tasks/{task['id']}", {**update, "title": "stale"}, status=409)
    reopened = await h.request("PATCH", f"/tasks/{task['id']}", {**update, "version": done["version"], "status": "open"})
    assert reopened["completed_at"] is None


async def complete_time(h, source=None):
    create = {"draft_id": str(uuid4()), "work_date": "2026-12-04"}
    if source: create.update(source_kind=source["kind"], source_id=source["id"], source_version=source["version"])
    row = await h.request("POST", "/time-drafts", create, status=201)
    value = {"work_date": "2026-12-04", "duration_minutes": 45, "billable": True, "narrative": "Reviewed documents"}
    return await h.request("PUT", f"/time-drafts/{row['id']}", {**value, "version": row["version"]})


async def test_time_approval_correction_withdrawal_and_totals(cockpit):
    h = cockpit
    row = await complete_time(h)
    path = f"/time-drafts/{row['id']}"
    await h.request("GET", path, actor="editor", status=404)
    body = {"version": row["version"], "source_token": row["source_token"], "acknowledged": True}
    approved = await h.request("POST", f"/time-records/{row['id']}/approve", body)
    await h.request("POST", f"/time-records/{row['id']}/approve", body)
    await h.request("POST", f"{path}/discard", {"version": approved["version"]}, status=409)
    assert (await h.request("GET", "/time-drafts"))["total"] == 0
    assert (await h.request("GET", "/time-records", actor="viewer"))["billable_minutes"] == 45
    correction = await h.request("POST", f"/time-records/{row['id']}/correction", {"version": approved["version"], "reason": "Correct duration", "draft_id": str(uuid4())})
    corrected = await h.request("PUT", f"/time-drafts/{correction['id']}", {"version": correction["version"], "work_date": "2026-12-04", "duration_minutes": 30, "billable": False, "narrative": "Reviewed documents"})
    replacement = await h.request("POST", f"/time-records/{corrected['id']}/approve", {"version": corrected["version"], "source_token": corrected["source_token"], "acknowledged": True})
    totals = await h.request("GET", "/time-records", actor="viewer")
    assert totals["billable_minutes"] == 0 and totals["non_billable_minutes"] == 30
    original = await h.request("GET", f"/time-records/{row['id']}", actor="viewer")
    assert original["status"] == "superseded" and original["snapshot"]["duration_minutes"] == 45 and original["replacement_id"] == replacement["id"]
    await h.request("POST", f"/time-records/{replacement['id']}/void", {"version": replacement["version"], "reason": "Duplicate"}, actor="editor", status=404)
    await h.request("POST", f"/time-records/{replacement['id']}/void", {"version": replacement["version"], "reason": "Duplicate"})
    assert (await h.request("GET", "/time-records"))["non_billable_minutes"] == 0


@pytest.mark.parametrize("minutes", [True, "30", 1.5, 0, -1, 1441])
async def test_time_rejects_invalid_minutes(cockpit, minutes):
    row = await cockpit.request("POST", "/time-drafts", {"draft_id": str(uuid4())}, status=201)
    await cockpit.request("PUT", f"/time-drafts/{row['id']}", {"version": row["version"], "work_date": None,
        "duration_minutes": minutes, "billable": None, "narrative": ""}, status=422)


async def test_time_concurrent_writes_and_discard_tombstone(cockpit):
    h = cockpit; row = await complete_time(h)
    async def save(narrative):
        return await h.client.put(f"/api/cases/{h.case}/time-drafts/{row['id']}", headers=h.tokens["owner"], json={
            "version": row["version"], "work_date": row["work_date"], "duration_minutes": 45, "billable": True, "narrative": narrative})
    results = await asyncio.gather(save("first tab"), save("second tab"))
    assert sorted(r.status_code for r in results) == [200, 409]
    current = await h.request("GET", f"/time-drafts/{row['id']}")
    await h.request("POST", f"/time-drafts/{row['id']}/discard", {"version": current["version"]})
    assert (await save("late save")).status_code == 409
    async with h.factory() as db:
        stored = await db.get(MatterTimeEntry, UUID(row["id"]))
        assert stored.narrative == "" and stored.source_snapshot is None


async def test_historical_source_requires_review_before_approval(cockpit):
    h = cockpit
    entry, _, source = await approved_debrief(h)
    row = await complete_time(h, source)
    published = await h.request("GET", f"/diary/{entry['id']}")
    await h.request("PATCH", f"/diary/{entry['id']}", {"version": published["version"], "entry_date": "2026-12-04", "title": "Changed", "body": "Updated source note"})
    await h.request("POST", f"/time-records/{row['id']}/approve", {"version": row["version"], "source_token": row["source_token"], "acknowledged": True}, status=409)
    fresh = await h.request("GET", f"/time-drafts/{row['id']}")
    assert not fresh["source"]["is_current_version"]
    await h.request("POST", f"/time-records/{row['id']}/approve", {"version": fresh["version"], "source_token": fresh["source_token"], "acknowledged": True})


async def test_client_update_generation_review_approval_and_withdrawal(cockpit):
    h = cockpit
    _, _, source = await approved_debrief(h)
    row = await h.request("POST", "/client-updates/drafts", {"draft_id": str(uuid4()), "source_id": source["id"], "source_version": source["version"]}, status=201)
    path = f"/client-updates/drafts/{row['id']}"
    content = {"recipient_name": "Client", "recipient_email": "client@example.com", "subject": "Authored subject", "body": "Authored text", "language": "en"}
    row = await h.request("PUT", path, {**content, "version": row["version"]})
    await h.request("GET", path, actor="editor", status=404)
    async def fake(source_text, language):
        return {"subject": "Suggested subject", "body": "Reviewed documents.", "language": language, "prompt_version": "test",
            "paragraphs": [{"text": "Reviewed documents.", "source_quote": "Reviewed documents."}], "reviewer_notes": ["PRIVATE_REVIEW_NOTE"]}
    h.monkeypatch.setattr(client_updates, "generate_update", fake)
    request = {"version": row["version"], "request_id": str(uuid4()), "source_token": row["source_token"]}
    generated = await h.request("POST", path + "/generate", request)
    assert generated["body"] == "Authored text" and generated["suggestion"]
    assert (await h.request("POST", path + "/generate", request))["version"] == generated["version"]
    await h.request("POST", path + "/approve", {"version": generated["version"], "source_token": generated["source_token"], "acknowledged": True}, status=409)
    applied = await h.request("POST", path + "/suggestion", {"version": generated["version"], "choice": "apply"})
    assert applied["recipient_email"] == content["recipient_email"] and applied["body"] == "Reviewed documents."
    assert (await h.request("POST", path + "/generate", request))["suggestion"] is None
    approved = await h.request("POST", path + "/approve", {"version": applied["version"], "source_token": applied["source_token"], "acknowledged": True})
    history = await h.request("GET", f"/client-updates/history/{row['id']}", actor="viewer")
    assert history["delivery_status"] == "not_sent" and "PRIVATE_REVIEW_NOTE" not in json.dumps(history)
    await h.request("POST", f"/client-updates/history/{row['id']}/withdraw", {"version": approved["version"], "reason": "Recipient changed"})
    history = await h.request("GET", f"/client-updates/history/{row['id']}", actor="viewer")
    assert history["status"] == "withdrawn" and history["snapshot"]["content"]["recipient_email"] == "client@example.com"
    async with h.factory() as db:
        raw = await db.get(MatterClientUpdate, UUID(row["id"]))
        assert "client@example.com" not in raw.payload and "Reviewed documents" not in raw.approval_snapshot
        audits = (await db.scalars(select(AuditLog).where(AuditLog.resource_type == "client_update"))).all()
        assert all("client@example.com" not in json.dumps(item.meta) for item in audits)


async def test_generation_cannot_replace_concurrent_edits(cockpit):
    h = cockpit; _, _, source = await approved_debrief(h)
    row = await h.request("POST", "/client-updates/drafts", {"draft_id": str(uuid4()), "source_id": source["id"], "source_version": source["version"]}, status=201)
    path = f"/client-updates/drafts/{row['id']}"
    entered, resume = asyncio.Event(), asyncio.Event()
    async def delayed(*args):
        entered.set(); await resume.wait()
        return {"subject": "AI", "body": "AI result", "language": "en", "paragraphs": [], "reviewer_notes": [], "prompt_version": "test"}
    h.monkeypatch.setattr(client_updates, "generate_update", delayed)
    task = asyncio.create_task(h.client.post(f"/api/cases/{h.case}{path}/generate", headers=h.tokens["owner"], json={"version": row["version"], "request_id": str(uuid4()), "source_token": row["source_token"]}))
    await asyncio.wait_for(entered.wait(), 5)
    try:
        await h.request("PUT", path, {"version": row["version"], "recipient_name": "", "recipient_email": "", "subject": "Human edit", "body": "Keep this", "language": "en"})
    finally:
        resume.set()
    assert (await task).status_code == 409
    assert (await h.request("GET", path))["body"] == "Keep this"


async def test_client_validation_and_provider_failure_keep_draft(cockpit):
    h = cockpit; _, _, source = await approved_debrief(h)
    row = await h.request("POST", "/client-updates/drafts", {"draft_id": str(uuid4()), "source_id": source["id"], "source_version": source["version"]}, status=201)
    path = f"/client-updates/drafts/{row['id']}"
    async def unavailable(*args): raise UpdateUnavailable("Synthetic provider unavailable")
    h.monkeypatch.setattr(client_updates, "generate_update", unavailable)
    await h.request("POST", path + "/generate", {"version": row["version"], "request_id": str(uuid4()), "source_token": row["source_token"]}, status=503)
    current = await h.request("GET", path)
    assert current["version"] == row["version"] and current["suggestion"] is None
    value = {"recipient_name": "Client", "recipient_email": "not an address", "subject": "Update", "body": "Hello", "language": "en"}
    current = await h.request("PUT", path, {**value, "version": current["version"]})
    await h.request("POST", path + "/approve", {"version": current["version"], "source_token": current["source_token"], "acknowledged": True}, status=422)


PROFILE = {"court_name": "Synthetic district court", "court_level": "district", "case_number": "TEST/1/2026", "cnr": "", "portal_url": "https://services.ecourts.gov.in/ecourtindia_v6/", "notes": "Test only"}


async def test_court_manual_history_revision_and_withdrawal(cockpit):
    h = cockpit
    profile = await h.request("PUT", "/court-tracking/profile", {**PROFILE, "version": 0})
    checked = datetime.now(timezone.utc) - timedelta(minutes=2)
    observation = {"observation_id": str(uuid4()), "profile_version": profile["version"], "kind": "hearing", "title": "Hearing report",
        "notes": "Synthetic notes", "event_date": "2026-12-20", "hearing_date_unavailable": False, "source_type": "official_portal",
        "source_url": PROFILE["portal_url"], "source_reference": "Case status", "checked_at": checked.isoformat(), "acknowledged": True}
    row = await h.request("POST", "/court-tracking/observations", observation, status=201)
    assert (await h.request("POST", "/court-tracking/observations", observation, status=201))["id"] == row["id"]
    await h.request("POST", "/court-tracking/observations", {**observation, "observation_id": str(uuid4()), "checked_at": (checked - timedelta(days=1)).isoformat(), "event_date": "2026-12-10"}, status=201)
    summary = await h.request("GET", "/court-tracking", actor="viewer")
    assert summary["automatic_sync"] is False and summary["latest_hearing"]["id"] == row["id"]
    await h.request("POST", f"/court-tracking/observations/{row['id']}/withdraw", {"version": row["version"], "reason": "Wrong date"}, actor="viewer", status=404)
    await h.request("POST", f"/court-tracking/observations/{row['id']}/withdraw", {"version": row["version"], "reason": "Wrong date"}, actor="editor")
    saved = await h.request("GET", f"/court-tracking/observations/{row['id']}")
    assert saved["snapshot"]["notes"] == "Synthetic notes" and saved["withdrawal"]["actor_name"] == "editor"
    await h.request("PUT", "/court-tracking/profile", {**PROFILE, "version": profile["version"], "case_number": "TEST/2/2026"})
    assert (await h.request("GET", "/court-tracking"))["latest_hearing"] is None
    assert all(item["historical_profile"] for item in (await h.request("GET", "/court-tracking/observations"))["items"])
    await h.request("POST", "/court-tracking/observations", {**observation, "observation_id": str(uuid4())}, status=409)


@pytest.mark.parametrize("change", [{"cnr": "bad"}, {"portal_url": "javascript:alert(1)"}, {"portal_url": "https://user:pass@example.com"}, {"case_number": "", "cnr": ""}])
async def test_court_profile_validation(cockpit, change):
    await cockpit.request("PUT", "/court-tracking/profile", {**PROFILE, **change, "version": 0}, status=422)


async def test_record_ids_cannot_cross_matter_or_private_author(cockpit):
    h = cockpit
    entry = await diary_entry(h)
    task = await h.request("POST", "/tasks", {"title": "Scoped task"}, status=201)
    time = await complete_time(h)
    update = await h.request("POST", "/client-updates/drafts", {"draft_id": str(uuid4())}, status=201)
    for path in (f"/diary/{entry['id']}", f"/tasks/{task['id']}",
                 f"/time-drafts/{time['id']}", f"/client-updates/drafts/{update['id']}"):
        response = await h.client.get(f"/api/cases/{h.second}{path}", headers=h.tokens["owner"])
        assert response.status_code == 404, (path, response.text)
    for actor in ("editor", "viewer", "folder", "stranger", "other"):
        for path, body in (
            (f"/time-drafts/{time['id']}", {"version": time["version"], "work_date": "2026-12-04", "duration_minutes": 30, "billable": False, "narrative": "Unauthorized"}),
            (f"/client-updates/drafts/{update['id']}", {"version": update["version"], "recipient_name": "", "recipient_email": "", "subject": "Unauthorized", "body": "Unauthorized", "language": "en"}),
        ):
            response = await h.client.put(f"/api/cases/{h.case}{path}", headers=h.tokens[actor], json=body)
            assert response.status_code in (403, 404), (actor, path, response.text)
    assert (await h.request("GET", f"/time-drafts/{time['id']}"))["narrative"] == "Reviewed documents"
    assert (await h.request("GET", f"/client-updates/drafts/{update['id']}"))["subject"] == ""


async def test_non_editors_cannot_create_shared_records(cockpit):
    h = cockpit
    for actor in ("viewer", "folder", "stranger", "other"):
        for method, path, body in (
            ("POST", "/diary", {"entry_date": "2026-12-04", "title": "Unauthorized", "body": "Unauthorized"}),
            ("POST", "/tasks", {"title": "Unauthorized"}),
            ("PUT", "/court-tracking/profile", {**PROFILE, "version": 0}),
        ):
            response = await h.client.request(method, f"/api/cases/{h.case}{path}", headers=h.tokens[actor], json=body)
            assert response.status_code in (403, 404), (actor, path, response.text)
    assert (await h.request("GET", "/diary"))["total"] == 0
    assert (await h.request("GET", "/tasks"))["total"] == 0
