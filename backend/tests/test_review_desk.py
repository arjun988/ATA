"""Review Desk end-to-end API, worker and file checks on disposable PostgreSQL."""
import asyncio
from datetime import datetime, timedelta, timezone
from io import BytesIO
import json
import os
import sys
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
import pytest_asyncio
from openpyxl import load_workbook
from sqlalchemy import select, update, delete

from app.api import deps, review_desk
from app.core.config import get_settings
from app.models.audit import AuditLog
from app.models.matter import CaseShare
from app.models.research import UploadedDocument
from app.models.review_desk import ReviewSource
from app.models.review_jobs import ReviewJobItem
from app.services import review_generation as generation, review_generation_jobs as worker
from app.services import crypto_at_rest, review_jobs, review_export, review_uploads
from test_cockpit_regression import cockpit

pytestmark = pytest.mark.skipif(not os.getenv("ORG_TEST_DATABASE_URL"), reason="Requires disposable database")
QUOTE = "The signed agreement records delivery"
TEXT = "📄 करार दिनांक · अनुबंध " + QUOTE + " on 2026-11-10 and 03/04/2025."
MODEL = "openai/synthetic"


def uid():
    return str(uuid4())


@pytest_asyncio.fixture
async def h(cockpit, monkeypatch, tmp_path):
    h = cockpit
    h.client._transport.app.include_router(review_desk.router, prefix="/api")
    async def allow(*args, **kwargs):
        return True
    monkeypatch.setattr(deps, "rate_limit", allow)
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    if not crypto_at_rest.encryption_enabled():
        monkeypatch.setattr(get_settings(), "data_encryption_key", "review-test-only")
        crypto_at_rest._fernet.cache_clear()
    h.base = f"/api/review-desk/matters/{h.case}"
    h.id, h.source, h.doc, h.q, h.actor = uid(), uid(), uid(), uid(), "owner"
    h.review = h.base + "/reviews/" + h.id
    h.content = dict(title="Synthetic register", purpose="PRIVATE BRIEF", questions=[
        dict(id=h.q, label="Delivery", prompt="When was delivery recorded?")])
    h.cite = dict(start=TEXT.index(QUOTE), end=TEXT.index(QUOTE)+len(QUOTE), quote=QUOTE)

    async def call(method, path="", body=None, status=200, actor=None):
        response = await h.client.request(method, path if path.startswith("/api/") else h.review + path,
                                          json=body, headers=h.tokens[actor or h.actor])
        assert response.status_code in ((status,) if isinstance(status, int) else status), (method, path, response.status_code, response.content[:300])
        if path == "/export" and response.status_code == 200:
            assert "no-store" in response.headers["cache-control"]
            return load_workbook(BytesIO(response.content))
        return response.json()

    async def upload(data=TEXT.encode(), name="contract.txt", mode="none", status=201):
        response = await h.client.post(h.base + "/uploads", headers=h.tokens[h.actor],
            files={"file": (name, data)}, data=dict(upload_id=h.doc, ocr=mode, language="eng+hin+mar", acknowledge_matter_sharing="true"))
        assert response.status_code == status, response.text
        return response.json()

    async def seed():
        await call("POST", h.base + "/reviews", dict(id=h.id, content=h.content), 201)
        await upload()
        preview = await call("POST", h.base + "/sources/" + h.doc + "/preview")
        h.attach = dict(version=1, request_id=h.source, source_document_id=h.doc,
                        source_token=preview["source_token"], acknowledge_retention=True)
        await call("POST", "/sources", h.attach, 201)

    h.call, h.upload, h.seed = call, upload, seed
    h.cell = f"/cells/{h.source}/{h.q}"
    h.manual = dict(version=2, request_id=uid(), status="answered", answer="=2+2", notes="नमस्ते 📄",
                    citations=[h.cite], acknowledge_review=True)
    h.job = dict(id=uid(), version=2, source_ids=[h.source], question_ids=[h.q], acknowledge_scope=True)
    h.scope = dict(version=2, grid=True, chronology=True)
    try:
        yield h
    finally:
        crypto_at_rest._fernet.cache_clear()


async def test_isolation_retention_and_stable_ids(h):
    await h.seed()
    for actor in ("viewer", "editor", "folder", "stranger", "other", "inactive", "unverified"):
        for method, path, body in (("GET", "", None), ("GET", "/sources/"+h.source, None),
                                    ("POST", "/export-preview", h.scope), ("GET", "/evidence", None)):
            await h.call(method, path, body, (401, 403, 404), actor)
    await h.call("GET", h.review.replace(h.case, h.second), status=404)
    await h.upload()
    await h.upload(b"changed", status=409)
    await h.call("POST", "/sources", h.attach, 201)
    await h.call("POST", "/sources", dict(h.attach, acknowledge_retention=False), 409)
    async with h.factory.begin() as db:
        src = await db.get(ReviewSource, UUID(h.source))
        doc = await db.get(UploadedDocument, UUID(h.doc))
        assert QUOTE not in src.payload and QUOTE not in doc.extracted_text
        doc.version += 1
    retry = dict(h.attach, request_id=uid(), version=2)
    await h.call("POST", "/sources", retry, 409)
    async with h.factory.begin() as db:
        (await db.get(UploadedDocument, UUID(h.doc))).case_id = UUID(h.second)
    await h.call("POST", "/sources", retry, 404)
    async with h.factory.begin() as db:
        await db.execute(delete(UploadedDocument).where(UploadedDocument.id == UUID(h.doc)))
    assert (await h.call("GET", "/sources/" + h.source))["snapshot"]["extracted_text"] == TEXT


async def test_manual_concurrency_history_archive(h):
    await h.seed()
    await h.call("PUT", h.cell, dict(h.manual, citations=[dict(h.cite, quote="X"*len(QUOTE))]), 422)
    results = await asyncio.gather(*(h.call("PUT", h.cell, dict(h.manual, request_id=uid()), (200, 409)) for _ in range(2)))
    assert sorted(r.get("version", 0) for r in results) == [0, 3]
    assert not (await h.call("GET", "/grid?revision=2"))["cells"]
    h.content["questions"][0]["prompt"] = "Revised question"
    await h.call("PUT", "", dict(version=3, request_id=uid(), content=h.content))
    assert (await h.call("GET", "/grid"))["cells"][0]["stale"]
    assert not (await h.call("GET", "/grid?revision=3"))["cells"][0]["stale"]
    await h.call("PUT", "", dict(version=4, request_id=uid(), content=h.content, archived=True))
    await h.call("PUT", h.cell, dict(h.manual, version=5), 409)
    await h.call("PUT", "", dict(version=5, request_id=uid(), content=h.content, archived=False))
    assert len((await h.call("GET", "/revisions"))["items"]) == 6


async def test_local_workers_retry_and_cancel(h):
    await h.seed()
    await h.call("POST", "/runs", h.job, 201)
    await h.call("POST", "/runs", h.job, 201)
    await h.call("POST", "/runs", dict(h.job, id=uid()), 409)
    path = "/runs/" + h.job["id"]
    await h.call("POST", path + "/cancel")
    retry = dict(id=uid(), acknowledge_scope=True)
    await h.call("POST", path + "/retry", retry, 201)
    await h.call("POST", path + "/retry", retry, 201)
    async def process():
        async with h.factory.begin() as db:
            return await review_jobs.process_one(db)
    # Both workers can observe a pending job. Only one may persist the pair.
    await asyncio.gather(process(), process())
    assert not await process()
    run = await h.call("GET", "/runs/" + retry["id"])
    assert run["state"] == "prepared" and run["done"] == 1
    ref = run["items"][0]["result"]["citations"][0]
    assert TEXT[ref["start"]:ref["end"]] == ref["quote"]
    await h.call("POST", "/export-preview", dict(h.scope, generated_run_id=retry["id"]), 409)


async def test_evidence_candidates_links_history_and_export_scope(h):
    await h.seed()
    scan = dict(version=2, source_ids=[h.source])
    items = (await h.call("POST", "/evidence-checks", scan))["items"]
    assert [x["content"]["date_precision"] for x in items] == ["exact", "unknown"]
    item = items[1]
    body = dict(version=2, id=uid(), candidate_key=item["key"], candidate_source_ids=[h.source],
                content=item["content"], citations=item["citations"], acknowledge_review=True)
    await h.call("POST", "/evidence", body, 201)
    await h.call("POST", "/evidence", dict(body, id=uid()), 409)
    assert len((await h.call("POST", "/evidence-checks", scan))["items"]) == 1
    path = "/evidence/" + body["id"]
    content = dict(item["content"], status="confirmed")
    edit = dict(version=2, request_id=uid(), entry_version=1, content=content,
                citations=item["citations"], acknowledge_review=True)
    await h.call("PUT", path, edit, 422)
    content["notes"] = "Ambiguous source date"
    await h.call("PUT", path, edit)
    dated = dict(id=uid(), version=2, acknowledge_review=True, citations=item["citations"],
                 content=dict(content, title="Approximate", event_date="2025-03-04", date_precision="approximate"),
                 links=[dict(entry_id=body["id"], revision=2)])
    await h.call("POST", "/evidence", dated, 201)
    scope = dict(h.scope, grid=False)
    preview = await h.call("POST", "/export-preview", scope)
    request = dict(scope, token=preview["token"], acknowledge_review=True)
    await h.call("POST", "/export", dict(request, grid=True), 409)
    await h.call("PUT", path, dict(edit, request_id=uid(), entry_version=2, content=dict(content, notes="Updated")))
    await h.call("PUT", path, dict(edit, request_id=uid()), 409)
    assert len((await h.call("GET", path + "/revisions"))["items"]) == 3
    await h.call("POST", "/export", request, 409)
    preview = await h.call("POST", "/export-preview", scope)
    assert preview["changed_links"] == 1 and preview["events"] == 2
    book = await h.call("POST", "/export", dict(request, token=preview["token"]))
    assert "Manual" not in book.sheetnames
    assert [r[1] for r in list(book["Chronology"].values)[1:]] == ["approximate", "unknown"]
    assert book["Chronology"]["K2"].value is True


async def test_revoke_during_export(h, monkeypatch):
    h.actor = "editor"
    await h.seed()
    preview = await h.call("POST", "/export-preview", h.scope)
    async def revoke(render, data):
        async with h.factory.begin() as db:
            await db.execute(delete(CaseShare).where(CaseShare.grantee_user_id == UUID(h.ids["editor"])))
        return render(data)
    monkeypatch.setattr(review_export, "run_in_threadpool", revoke)
    await h.call("POST", "/export", dict(h.scope, token=preview["token"], acknowledge_review=True), (403, 404))
    await h.call("GET", status=(403, 404))


async def test_pdf_gaps_pages_ocr_and_failures(h):
    from fpdf import FPDF
    await h.upload(b"not a pdf", "broken.pdf", status=422)
    await h.upload(b"   ", status=422)
    await h.upload(b"x"*200001, status=422)
    pdf = FPDF()
    pdf.set_font("Helvetica", size=24)
    pdf.add_page()
    pdf.text(20, 40, "Contract delivery")
    pdf.add_page()
    pdf.add_page()
    pdf.text(20, 40, "Agreement signed")
    raw = bytes(pdf.output())
    await h.upload(raw, "sample.pdf")
    src = (await h.call("POST", h.base + "/sources/" + h.doc + "/preview"))["snapshot"]
    assert src["extraction"]["needs_review_pages"] == [2]
    p = src["pages"][2]
    assert "Agreement signed" in src["extracted_text"][p["start"]:p["end"]]
    await h.call("POST", h.base + "/reviews", dict(id=h.id, content=h.content), 201)
    token = (await h.call("POST", h.base + "/sources/" + h.doc + "/preview"))["source_token"]
    await h.call("POST", "/sources", dict(version=1, request_id=h.source, source_document_id=h.doc,
                 source_token=token, acknowledge_retention=True), 201)
    await h.call("PUT", h.cell, dict(h.manual, citations=[dict(start=p["start"], end=p["start"]+9, quote="Agreement")]))
    assert (await h.call("GET", "/grid"))["cells"][0]["citations"][0]["pages"] == [3]
    ocr = review_uploads.prepare(raw, ".pdf", "all", "eng+hin+mar")
    assert ocr["extraction"]["needs_review_pages"] == [2]
    assert "agreement" in ocr["extracted_text"][ocr["pages"][2]["start"]:].lower()


def enable_provider(h, response=None):
    settings = get_settings()
    h.monkeypatch.setattr(settings, "review_answers_enabled", True)
    h.monkeypatch.setattr(settings, "review_answer_model", MODEL)
    h.monkeypatch.setattr(settings, "openai_api_key", "synthetic")
    async def fake(**kwargs):
        if isinstance(response, Exception):
            raise response
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=response))])
    h.monkeypatch.setitem(sys.modules, "litellm", SimpleNamespace(acompletion=fake))
    return dict(h.job, mode="generated", acknowledge_provider=True, provider_model=MODEL)


def suggestion(quote=QUOTE):
    return json.dumps(dict(status="answered", claims=[dict(text="Model suggestion",
            evidence=[dict(source_id="S1", quote=quote)])]))


@pytest.mark.parametrize("outcome", ["cancel", "archive", "revoke", "expire"])
async def test_worker_lease_and_late_result(h, outcome):
    h.actor = "editor"
    await h.seed()
    job = enable_provider(h)
    path = "/runs/" + job["id"]
    await h.call("POST", "/runs", job, 201)
    await h.call("POST", "/export-preview", dict(h.scope, generated_run_id=job["id"]), 409)
    async def claim():
        async with h.factory.begin() as db:
            return (await worker.claim_next(db))[1]
    claims = [c for c in await asyncio.gather(claim(), claim()) if c]
    assert len(claims) == 1
    if outcome == "cancel":
        await h.call("POST", path + "/cancel")
    elif outcome == "archive":
        await h.call("PUT", "", dict(version=2, request_id=uid(), content=h.content, archived=True))
    elif outcome == "revoke":
        async with h.factory.begin() as db:
            await db.execute(update(CaseShare).where(CaseShare.grantee_user_id == UUID(h.ids["editor"])).values(role="viewer"))
    else:
        async with h.factory.begin() as db:
            await db.execute(update(ReviewJobItem).where(ReviewJobItem.id == claims[0]["item_id"]).values(
                lease_expires_at=datetime.now(timezone.utc)-timedelta(seconds=1)))
        assert await claim() is None
    async with h.factory.begin() as db:
        await worker.publish(db, claims[0], {"late": True}, None)
    run = await h.call("GET", path)
    assert run["state"] == {"cancel": "cancelled", "archive": "blocked", "revoke": "blocked", "expire": "failed"}[outcome]
    assert run["items"][0]["result"] is None
    if outcome == "expire":
        assert run["items"][0]["error_code"] == "provider_interrupted"


@pytest.mark.parametrize("raw", [suggestion("this quotation does not exist"), "corrupt json", RuntimeError("DO NOT LEAK")])
async def test_unsupported_response_and_transport_error(h, raw):
    await h.seed()
    job = enable_provider(h, raw)
    await h.call("POST", "/runs", job, 201)
    await worker.process_next(h.factory)
    item = (await h.call("GET", "/runs/" + job["id"]))["items"][0]
    assert "DO NOT LEAK" not in str(item)
    if isinstance(raw, Exception):
        assert item["error_code"] == "provider_unavailable"
    else:
        assert item["result"]["status"] == "unverified" and not item["result"]["claims"]


def test_limited_and_missing_coverage():
    snap = dict(extracted_text=TEXT, extraction=dict(needs_review_pages=[2]))
    sources, coverage = generation.evidence(snap, {})
    assert generation.validated(suggestion(), sources, snap, coverage)["status"] == "partial"
    assert generation.validated('{"status":"insufficient","claims":[]}', sources, snap, coverage)["status"] == "insufficient"
    _, coverage = generation.evidence(dict(extracted_text=TEXT*500), dict(prompt="delivery", label="delivery"))
    assert coverage["sent_characters"] <= 6000 and not coverage["full_retained_text"]


async def test_workbook_decisions_and_provenance(h):
    await h.seed()
    await h.call("POST", "/runs", dict(h.job, mode="generated", acknowledge_provider=True, provider_model=MODEL), 409)
    job = enable_provider(h, suggestion())
    await h.call("POST", "/runs", job, 201)
    await worker.process_next(h.factory)
    path = "/runs/" + job["id"]
    run = await h.call("GET", path)
    item = run["items"][0]
    assert item["result"]["status"] == "answered"
    await h.call("PUT", h.cell, h.manual)
    scope = dict(h.scope, version=3, generated_run_id=job["id"])
    await h.call("POST", "/evidence", dict(id=uid(), version=3, acknowledge_review=True,
        content=dict(kind="event", status="confirmed", title="Delivery", detail="Confirmed source wording",
                     date_precision="exact", event_date="2026-11-10", date_text="2026-11-10"),
        citations=[dict(h.cite, source_id=h.source)]), 201)
    path += "/items/" + item["id"] + "/decisions"
    await h.call("POST", path, dict(version=3, decision_version=0, id=uid(), status="needs_review", acknowledge_review=True), 201)
    preview = await h.call("POST", "/export-preview", scope)
    body = dict(version=3, decision_version=1, id=uid(), status="accepted", answer="Human revision", citation_ids=["C1"], acknowledge_review=True)
    await h.call("POST", path, dict(body, citation_ids=["C2"]), 422)
    await h.call("POST", path, body, 201)
    await h.call("POST", path, body, 201)
    await h.call("POST", path, dict(body, id=uid()), 409)
    assert len((await h.call("GET", path))["items"]) == 2
    await h.call("POST", "/export", dict(scope, token=preview["token"], acknowledge_review=True), 409)
    preview = await h.call("POST", "/export-preview", scope)
    await h.call("POST", "/export", dict(scope, token=preview["token"], acknowledge_review=False), 422)
    book = await h.call("POST", "/export", dict(scope, token=preview["token"], acknowledge_review=True))
    assert book["Claims"]["C2"].value == "Model suggestion"
    assert book["Decisions"]["C2"].value == "Human revision"
    assert book["Answer grid"]["C2"].value == "=2+2" and book["Manual"]["E2"].value == h.manual["notes"]
    assert all(cell.data_type != "f" and cell.value != "PRIVATE BRIEF" for sheet in book for row in sheet for cell in row)
    assert len(list(book["Citations"].values)) == 5
    for r in list(book["Citations"].values)[1:]:
        assert TEXT[r[5]:r[6]] == r[7] == QUOTE
    async with h.factory() as db:
        audits = (await db.scalars(select(AuditLog).where(
            AuditLog.action == "review_desk.working_copy_exported", AuditLog.resource_id == h.id))).all()
        assert len(audits) == 1 and audits[0].resource_id == h.id and QUOTE not in str(audits[0].meta)
