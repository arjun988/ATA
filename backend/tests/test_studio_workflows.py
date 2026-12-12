"""Final Studio HTTP/DB acceptance. Disposable database and fake providers only."""
import asyncio
import io
import json
import os
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
import pytest_asyncio
from docx import Document
from sqlalchemy import delete, select

from app.api import deps, drafting_studio, vault
from app.core.config import get_settings
from app.models.user import User
from app.models.matter import CaseShare
from app.models.drafting_studio import StudioDraftRevision
from app.models.audit import AuditLog
from app.services import studio_assistance as assistance, drafting_studio as service
from test_cockpit_regression import cockpit
from test_vault_workflows import collection, publish, upload

pytestmark = pytest.mark.skipif(not os.environ.get("ORG_TEST_DATABASE_URL"), reason="Requires disposable database")


@pytest_asyncio.fixture
async def h(cockpit, monkeypatch):
    h = cockpit
    for module in (drafting_studio, vault):
        h.client._transport.app.include_router(module.router, prefix="/api")
    async def allow(*args, **kwargs): return True
    monkeypatch.setattr(deps, "rate_limit", allow)
    async def call(method, path, body=None, actor="owner", status=200):
        response = await h.client.request(method, "/api/vault" + path, json=body, headers=h.tokens[actor])
        assert response.status_code == status, response.text
        return response.json()
    async def studio(method, path, body=None, actor="owner", status=200):
        response = await h.client.request(method, "/api/studio" + path, json=body, headers=h.tokens[actor])
        assert response.status_code == status, (path, response.status_code, response.text)
        assert "no-store" in response.headers.get("cache-control", "") or status >= 400
        return response
    h.call, h.studio = call, studio
    return h


def path(h, draft=None):
    return f"/matters/{h.case}/drafts" + (f"/{draft['id']}" if draft else "")


async def draft(h, text="Synthetic wording न्याय 😀. CrPC S. 41A.", actor="owner", **extra):
    body = {"id": str(uuid4()), "content": {"title": "Synthetic draft", "body_markdown": text,
        "instructions": "PRIVATE instruction not for export", "language": "en"}, **extra}
    return (await h.studio("POST", path(h), body, actor, 201)).json()


async def save(h, row, text, actor="owner", archived=False, **extra):
    body = {"request_id": str(uuid4()), "version": row["version"],
        "content": {**row["content"], "body_markdown": text}, "archived": archived, **extra}
    response = await h.studio("PUT", path(h, row), body, actor)
    return response.json(), body


async def template(h):
    return (await h.studio("POST", "/templates", {"id": str(uuid4()), "content": {
        "name": "Synthetic template", "body_markdown": "Template original", "style_notes": "PRIVATE STYLE"}}, "stranger", 201)).json()


async def test_private_drafts_no_admin_or_cross_org_bypass(h):
    row = await draft(h)
    for actor in ("editor", "viewer", "stranger", "other", "folder", "inactive", "unverified"):
        res = await h.client.get("/api/studio" + path(h, row), headers=h.tokens[actor])
        assert res.status_code in (401, 403, 404), (actor, res.text)
    assert (await h.studio("GET", path(h), actor="editor")).json()["total"] == 0
    for actor in ("viewer", "stranger", "other", "folder", "inactive", "unverified"):
        res = await h.client.post("/api/studio" + path(h), json={"id": str(uuid4()), "content": {"title": "No"}}, headers=h.tokens[actor])
        assert res.status_code in (401, 403, 404)
    assert (await h.client.get("/api/studio" + path(h, row))).status_code == 401
    other = await draft(h, actor="editor")
    await h.studio("GET", path(h, other), actor="owner", status=404)


async def test_publication_is_explicit_and_template_snapshot_retained(h):
    row = await template(h)
    assert not (await h.studio("GET", "/templates")).json()["items"]
    await h.studio("POST", f"/templates/{row['id']}/publish", {"version": 1, "revision": 1, "acknowledge_organization_sharing": False}, "stranger", 422)
    pub = (await h.studio("POST", f"/templates/{row['id']}/publish", {"version": 1, "revision": 1, "acknowledge_organization_sharing": True}, "stranger")).json()
    d = await draft(h, "", template_id=row["id"], template_revision=1)
    assert d["content"]["body_markdown"] == "Template original"
    edit = (await h.studio("PUT", f"/templates/{row['id']}", {"request_id": str(uuid4()), "version": pub["version"], "content": {**row["content"], "body_markdown": "Unpublished edit"}}, "stranger")).json()
    assert (await h.studio("GET", f"/templates/{row['id']}")).json()["content"]["body_markdown"] == "Template original"
    await h.studio("GET", f"/templates/{row['id']}/revisions", status=403)
    await h.studio("POST", f"/templates/{row['id']}/archive", {"version": edit["version"], "archived": True}, "stranger")
    retained = (await h.studio("GET", path(h, d))).json()
    assert retained["template"]["content"]["body_markdown"] == "Template original"
    assert not (await h.studio("GET", "/templates", actor="other")).json()["items"]


async def test_create_retry_collision_save_conflict_and_history(h):
    body = {"id": str(uuid4()), "content": {"title": "Retry", "body_markdown": "Original"}}
    first = (await h.studio("POST", path(h), body, status=201)).json()
    assert (await h.studio("POST", path(h), body, status=201)).json() == first
    await h.studio("POST", path(h), {**body, "content": {"title": "Collision"}}, status=409)
    second, command = await save(h, first, "Updated")
    assert (await h.studio("PUT", path(h, first), command)).json() == second
    await h.studio("PUT", path(h, first), {**command, "request_id": str(uuid4())}, status=409)
    other = await draft(h)
    await h.studio("PUT", path(h, other), {**command, "version": 1}, status=409)
    history = (await h.studio("GET", path(h, first) + "/revisions?limit=1")).json()
    assert history["has_more"] and history["items"][0]["revision"] == 2
    original = (await h.studio("GET", path(h, first) + "/revisions/1")).json()
    restored, _ = await save(h, second, original["content"]["body_markdown"])
    assert restored["version"] == 3 and restored["content"]["body_markdown"] == "Original"
    async with h.factory() as db:
        payload = (await db.scalar(select(StudioDraftRevision).where(StudioDraftRevision.draft_id == UUID(first["id"]), StudioDraftRevision.number == 3))).payload
        assert "Original" not in payload and service.decode(payload)["content"]["body_markdown"] == "Original"


async def test_archive_read_only_revocation_and_export(h):
    row = await draft(h, actor="editor")
    archived, _ = await save(h, row, row["content"]["body_markdown"], "editor", True)
    await h.studio("POST", path(h, row) + "/review", {"version": 2}, "editor", 409)
    assert (await h.studio("GET", path(h), actor="editor")).json()["total"] == 0
    async with h.factory() as db:
        share = await db.scalar(select(CaseShare).where(CaseShare.case_id == UUID(h.case), CaseShare.grantee_user_id == UUID(h.ids["editor"])))
        share.role = "viewer"; await db.commit()
    await h.studio("GET", path(h, row), actor="editor")
    await h.studio("POST", path(h, row) + "/working-copy", {"version": 2, "format": "markdown", "acknowledge_review": True}, "editor")
    await h.studio("PUT", path(h, row), {"request_id": str(uuid4()), "version": 2, "content": archived["content"]}, "editor", 404)
    async with h.factory() as db:
        await db.execute(delete(CaseShare).where(CaseShare.grantee_user_id == UUID(h.ids["editor"]))); await db.commit()
    await h.studio("GET", path(h, row), actor="editor", status=404)


@pytest.mark.parametrize("format", ["docx", "markdown"])
async def test_export_exact_snapshot_no_private_notes(h, format):
    row = await draft(h, "# Heading\n\nUnicode न्याय 😀 & <tag>\n\n- A list item")
    endpoint = path(h, row) + "/working-copy"
    await h.studio("POST", endpoint, {"version": 1, "format": format, "acknowledge_review": False}, status=422)
    await h.studio("POST", endpoint, {"version": 99, "format": format, "acknowledge_review": True}, status=409)
    result = await h.studio("POST", endpoint, {"version": 1, "format": format, "acknowledge_review": True})
    assert result.headers["x-content-type-options"] == "nosniff" and "attachment" in result.headers["content-disposition"]
    text = "\n".join(p.text for p in Document(io.BytesIO(result.content)).paragraphs) if format == "docx" else result.text
    assert "PRIVATE instruction" not in text and "PRIVATE WORKING COPY" in text and "न्याय 😀 & <tag>" in text
    if format == "markdown": assert row["content"]["body_markdown"] in text
    await h.studio("POST", endpoint, {"version": 1, "format": format, "acknowledge_review": True}, "stranger", 404)


async def test_local_review_source_links_and_code_boundaries(h):
    text = '😀 CrPC S. 41A. CrPC S. 41(2). IPC S. 302. Evidence Act S. 65B. "Termination requires thirty days written notice."'
    row = await draft(h, text)
    col = await collection(h); publication, _ = await publish(h, col, await upload(h, text))
    ref = {"version_id": publication["publication"]["id"], "start": 0, "end": len(text)}
    result = (await h.studio("POST", path(h, row) + "/review", {"version": 1, "sources": [ref]})).json()
    assert all(x["status"] == "text_match" for x in result["anchors"])
    assert result["quotations"][0]["source_ids"] == ["S1"]
    assert {m["old_ref"] for m in result["mappings"]} == {"CrPC S. 41A", "IPC S. 302", "Evidence Act S. 65B"}
    for item in result["mappings"]: assert text[item["start"]:item["end"]] == item["text"]
    await h.studio("POST", path(h, row) + "/review", {"version": 1, "sources": [ref, ref]}, status=422)
    await h.call("POST", f"/collections/{col['id']}/documents/{publication['document']['id']}/withdraw", {"version": 1, "reason": "withdraw test"})
    await h.studio("POST", path(h, row) + "/review", {"version": 1, "sources": [ref]}, status=404)


async def test_review_caps_and_no_implicit_verification(h):
    row = await draft(h, " ".join(f"Section {i}" for i in range(100)))
    result = (await h.studio("POST", path(h, row) + "/review", {"version": 1})).json()
    assert result["partial"] and len(result["anchors"]) == 80
    assert all(x["status"] == "unverified" for x in result["anchors"])
    assert assistance.review_text("Nothing recognizable [S1]", [])["anchors"] == []


def provider(monkeypatch, complete):
    monkeypatch.setattr(get_settings(), "studio_assistance_enabled", True)
    monkeypatch.setattr(get_settings(), "gemini_api_key", "synthetic-key-never-used")
    monkeypatch.setattr(assistance, "get_llm", lambda: SimpleNamespace(complete=complete))


async def test_generation_opt_in_and_separate_saved_wording(h, monkeypatch):
    row = await draft(h)
    endpoint = path(h, row) + "/suggest"
    await h.studio("POST", endpoint, {"version": 1}, status=422)
    await h.studio("POST", endpoint, {"version": 1, "acknowledge_provider": True}, status=409)
    calls = []
    async def fake(messages, **kwargs):
        calls.append(messages)
        assert kwargs["web_search"] is False and kwargs["training_consent"] is False and kwargs["redact_errors"] is True
        return json.dumps({"body_markdown": "Proposed wording [TO CONFIRM]", "notes": ["Review facts"], "evidence": []})
    provider(monkeypatch, fake)
    result = (await h.studio("POST", endpoint, {"version": 1, "acknowledge_provider": True})).json()
    assert len(calls) == 1 and result["suggestion"]["body_markdown"].startswith("Proposed")
    assert (await h.studio("GET", path(h, row))).json()["content"] == row["content"]
    async with h.factory() as db:
        records = (await db.scalars(select(AuditLog).where(AuditLog.action.like("studio.%")))).all()
        assert "PRIVATE instruction" not in str([r.meta for r in records])


@pytest.mark.parametrize("output", ["not-json", '{"body_markdown":"bad"}', json.dumps({"body_markdown": "Claim [S9]", "notes": [], "evidence": []}), json.dumps({"body_markdown": "Claim", "notes": [], "evidence": [{"source_id": "S1", "quote": "An invented quotation"}]}), "x" * 60001])
async def test_invalid_generation_discarded(h, monkeypatch, output):
    row = await draft(h)
    async def fake(*args, **kwargs): return output
    provider(monkeypatch, fake)
    result = await h.studio("POST", path(h, row) + "/suggest", {"version": 1, "acknowledge_provider": True}, status=502)
    assert "invented quotation" not in result.text
    assert (await h.studio("GET", path(h, row))).json()["version"] == 1


async def test_selected_evidence_and_reference_notes(h, monkeypatch):
    text = "Termination requires thirty days written notice."
    col = await collection(h); pub, _ = await publish(h, col, await upload(h, text))
    row = await draft(h)
    async def fake(messages, **kwargs):
        payload = json.loads(messages[1]["content"])
        assert payload["sources"][0]["excerpt"] == text
        return json.dumps({"body_markdown": "Notice applies [S1]", "notes": [], "evidence": [{"source_id": "S1", "quote": text}]})
    provider(monkeypatch, fake)
    result = (await h.studio("POST", path(h, row) + "/suggest", {"version": 1, "acknowledge_provider": True,
        "sources": [{"version_id": pub["publication"]["id"], "start": 0, "end": len(text)}]})).json()
    assert pub["publication"]["id"] in result["suggestion"]["body_markdown"]


@pytest.mark.parametrize("change", ["draft", "revoke", "inactive"])
async def test_revalidation_after_provider_io(h, monkeypatch, change):
    row = await draft(h, actor="editor")
    async def fake(*args, **kwargs):
        # This mutation must complete while generation is in flight: no org lock
        # may remain held by the suggestion request.
        if change == "draft": await asyncio.wait_for(save(h, row, "Concurrent update", "editor"), 3)
        else:
            async with h.factory() as db:
                if change == "revoke": await db.execute(delete(CaseShare).where(CaseShare.grantee_user_id == UUID(h.ids["editor"])))
                else:
                    actor = await db.get(User, UUID(h.ids["editor"])); actor.is_active = False
                await db.commit()
        return json.dumps({"body_markdown": "Must not return", "notes": [], "evidence": []})
    provider(monkeypatch, fake)
    response = await h.studio("POST", path(h, row) + "/suggest", {"version": 1, "acknowledge_provider": True}, "editor", {"draft": 409, "revoke": 404, "inactive": 401}[change])
    assert "Must not return" not in response.text


async def test_limits_and_provider_failure_preserve_draft(h, monkeypatch):
    row = await draft(h, "x" * 81000)
    async def forbidden(*args, **kwargs): raise AssertionError("Must not call")
    provider(monkeypatch, forbidden)
    await h.studio("POST", path(h, row) + "/suggest", {"version": 1, "acknowledge_provider": True}, status=422)
    small = await draft(h)
    async def fail(*args, **kwargs): raise TimeoutError("PRIVATE provider diagnostics")
    provider(monkeypatch, fail)
    res = await h.studio("POST", path(h, small) + "/suggest", {"version": 1, "acknowledge_provider": True}, status=502)
    assert "PRIVATE provider diagnostics" not in res.text
