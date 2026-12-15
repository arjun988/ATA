"""Exercise private hearing practice against a disposable, migrated PostgreSQL database."""
import asyncio
import json
import os
import sys
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
import pytest_asyncio
from sqlalchemy import delete, select, update

from app.api import deps, hearing_prep, review_desk
from app.core.config import get_settings
from app.models.audit import AuditLog
from app.models.hearing_prep import HearingFollowup
from app.models.legal import LegalChunk, LegalDocument
from app.models.matter import CaseShare
from app.services import hearing_debrief
from test_cockpit_regression import cockpit

pytestmark = pytest.mark.skipif(not os.getenv("ORG_TEST_DATABASE_URL"), reason="Requires disposable database")
QUOTE = "Written notice must precede delivery."
RECORD = "📄 अनुबंध\nThe courier recorded delivery on 10 December 2026."


def uid():
    return str(uuid4())


def turn(version, answer="", **kwargs):
    return dict(request_id=uid(), version=version, action="answer" if answer else "skip", answer=answer, **kwargs)


@pytest_asyncio.fixture
async def h(cockpit, monkeypatch, tmp_path):
    h = cockpit
    for module in (hearing_prep, review_desk):
        h.client._transport.app.include_router(module.router, prefix="/api")

    async def allow(*args, **kwargs):
        return True

    monkeypatch.setattr(deps, "rate_limit", allow)
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    h.base = f"/api/hearing-prep/matters/{h.case}/sessions"
    h.start = dict(id=uid(), title="Private hearing", mode="bench", representing="Applicant",
                   issue="Was there timely delivery?", relief="Extension", outline="Private strategy")
    h.path = h.base + "/" + h.start["id"]
    h.actor = "owner"
    h.manual = dict(request_id=uid(), version=1, quote=QUOTE, kind="authority", stance="adverse",
                    source=dict(origin="manual", title="Private title", citation="Synthetic §7"),
                    note="Private annotation", acknowledge_retention=True)

    async def call(method="GET", path="", body=None, status=200, actor=None):
        response = await h.client.request(method, path if path.startswith("/api") else h.path + path,
                                          json=body, headers=h.tokens[actor or h.actor])
        assert response.status_code in ((status,) if isinstance(status, int) else status), (
            path, response.status_code, response.text[:280])
        if response.is_success:
            assert "no-store" in response.headers["cache-control"]
        return response.json()

    async def challenge(mode, reference_ids, version=1, turn_ids=None):
        scope = dict(version=version, mode=mode, reference_ids=reference_ids, turn_ids=turn_ids or [])
        preview = await call("POST", "/followups/preview", scope)
        assert "Private" not in json.dumps(preview["context"])
        return dict(**scope, request_id=uid(), token=preview["token"], model=preview["model"],
                    acknowledge_scope=True, acknowledge_provider=mode == "model")

    h.call, h.challenge = call, challenge
    return h


async def test_private_author_and_revocation(h):
    h.actor = "editor"
    h.start["mode"] = "opposing"
    await h.call("POST", h.base, h.start, 201)
    for n in range(1, 6):
        await h.call("POST", "/turns", turn(n), 201)
    for actor in ("owner", "viewer", "folder", "inactive", "unverified", "stranger", "other"):
        for path in ("", "/debrief"):
            await h.call("GET", path, status=(401, 403, 404), actor=actor)
        await h.call("POST", "/sources/search", {"origin": "upload"}, (401, 403, 404), actor)
    assert not (await h.call("GET", h.base, actor="owner"))["items"]
    await h.call("POST", h.base, dict(h.start, id=uid()), (403, 404), "viewer")
    share = CaseShare.grantee_user_id == UUID(h.ids["editor"])
    async with h.factory.begin() as db:
        await db.execute(update(CaseShare).where(share).values(role="viewer"))
    report = await h.call("GET", "/debrief")
    assert len([f for f in report["findings"] if f["kind"] == "skipped"]) == 5
    assert report["outline"][-1]["title"] == "Safeguards"
    await h.call("POST", "/references", h.manual, (403, 404))
    async with h.factory.begin() as db:
        await db.execute(delete(CaseShare).where(share))
    await h.call("GET", "/debrief", status=(403, 404))


async def test_concurrency_and_retries(h):
    initial = await h.call("POST", h.base, h.start, 201)
    assert await h.call("POST", h.base, h.start, 201) == initial
    await h.call("POST", h.base, dict(h.start, title="Changed"), 409)
    await h.call("GET", "/debrief", status=409)
    await h.call("GET", h.path.replace(h.case, h.second), status=404)
    await h.call("POST", "/turns", turn(1, "Words", origin="voice_assisted"), 422)
    await h.call("POST", "/turns", turn(1, "Words", interruption="Forged challenge"), 409)
    await h.call("POST", "/turns", turn(1, "Words", reference_ids=[uid()]), 422)
    first = turn(1, "Original answer")
    a, b = await asyncio.gather(*(h.call("POST", "/turns", first, 201) for _ in range(2)))
    assert a == b and len(a["turns"]) == 1
    await h.call("POST", "/turns", dict(first, answer="Changed"), 409)
    results = await asyncio.gather(*(h.call("POST", "/turns", turn(2, text), (201, 409))
                                     for text in ("Second", "Alternative")))
    assert sum("turns" in r for r in results) == 1
    assert (await h.call("POST", "/turns", first, 201))["completed"] == 2
    assert (await h.call("GET", h.base))["items"][0]["version"] == 3


async def test_library_stale_preview_retained_copy(h):
    await h.call("POST", h.base, h.start, 201)
    doc, chunk = uuid4(), uuid4()
    async with h.factory.begin() as db:
        db.add(LegalDocument(id=doc, title=str(doc), source_url="https://example.invalid",
                             source_authority="Synthetic", jurisdiction="Test", document_type="note"))
        await db.flush()
        db.add(LegalChunk(id=chunk, document_id=doc, content=QUOTE))
    selector = dict(origin="library", source_id=str(chunk))
    results = await h.call("POST", "/sources/search", dict(origin="library", query=str(doc)))
    assert results["items"][0]["id"] == str(chunk)
    p = await h.call("POST", "/sources/preview", selector)
    source = dict(**selector, start=0, end=len(QUOTE), token=p["token"])
    body = dict(h.manual, source=source)
    await h.call("POST", "/references", dict(body, quote="!" + QUOTE[1:]), 422)
    async with h.factory.begin() as db:
        await db.execute(update(LegalChunk).where(LegalChunk.id == chunk).values(content=QUOTE + " Revised"))
    await h.call("POST", "/references", body, 409)
    source["token"] = (await h.call("POST", "/sources/preview", selector))["token"]
    saved = await h.call("POST", "/references", body, 201)
    async with h.factory.begin() as db:
        await db.execute(delete(LegalChunk).where(LegalChunk.id == chunk))
        await db.execute(delete(LegalDocument).where(LegalDocument.id == doc))
    await h.call("POST", "/sources/preview", selector, 404)
    assert await h.call("POST", "/references", body, 201) == saved
    assert (await h.call())["references"] == [saved]


async def test_complete_hearing(h):
    initial = await h.call("POST", h.base, h.start, 201)
    doc = uid()
    upload = await h.client.post(f"/api/review-desk/matters/{h.case}/uploads", headers=h.tokens["owner"],
        files={"file": ("contract.txt", ("Header 📚\r\n" + RECORD).encode())},
        data=dict(upload_id=doc, ocr="none", language="eng", acknowledge_matter_sharing="true"))
    assert upload.status_code == 201, upload.text
    assert (await h.call("POST", "/sources/search", dict(origin="upload")))["items"][0]["id"] == doc
    p = await h.call("POST", "/sources/preview", dict(origin="upload", source_id=doc))
    start = p["text"].index(RECORD)
    source = dict(origin="upload", source_id=doc, start=start, end=start+len(RECORD), token=p["token"])
    record = dict(h.manual, request_id=uid(), source=source, quote=RECORD, kind="record", stance="supporting")
    saved = await h.call("POST", "/references", record, 201)
    assert saved["quote"] == RECORD and saved["source"]["pages"] == []
    await h.call("POST", "/references", dict(record, request_id=uid()), 409)
    await h.call("POST", "/references", dict(h.manual, acknowledge_retention=False), 422)
    ref = await h.call("POST", "/references", h.manual, 201)
    answer = turn(1, "Allow extra time for the delivery record.", origin="voice_assisted",
                  reviewed_dictation=True, interruption=initial["next_interruption"])
    await h.call("POST", "/turns", answer, 201)
    body = await h.challenge("local", [ref["id"]], 2, [answer["request_id"]])
    job = await h.call("POST", "/followups", body, 201)
    assert job["challenge"]["angle"] == "reconcile"
    assert await h.call("POST", "/followups", body, 201) == job
    await h.call("POST", "/turns", turn(2), 409)
    second = turn(2, "The test depends on notice.", followup_id=job["id"])
    await h.call("POST", "/turns", second, 201)
    await h.call("POST", "/turns", turn(3, "The courier recorded delivery on 2026-12-12.",
                                       reference_ids=[saved["id"]]), 201)
    await h.call("POST", "/turns", turn(4), 201)
    last = turn(5, "Limit the extension to a single day.")
    done = await h.call("POST", "/turns", last, 201)
    assert done["finished"] and [t["number"] for t in done["turns"]] == [1, 2, 3, 4, 5]
    assert done["turns"][1]["followup"] == job
    assert await h.call("POST", "/turns", second, 201) == done
    await h.call("POST", "/turns", turn(6), 409)
    await h.call("POST", "/references", dict(record, request_id=uid(), version=6), 409)
    report = await h.call("GET", "/debrief")
    flags = {f["kind"]: f for f in report["findings"]}
    assert {"adverse", "authority", "skipped", "date", "brief"} <= flags.keys()
    assert "2026-12-12" in flags["date"]["answer_excerpt"]
    assert "10 December" in flags["date"]["source_excerpt"]
    assert flags["date"]["reference_ids"] == report["outline"][2]["reference_ids"] == [saved["id"]]
    assert report["outline"][3]["excerpt"] == "" and report["cited"] == 1
    assert await h.call() == done
    async with h.factory.begin() as db:
        log = await db.scalar(select(AuditLog).where(AuditLog.action == "hearing_prep.debrief_read",
                                                    AuditLog.resource_id == done["id"]))
        assert log.resource_id == done["id"] and set(log.meta) == {"organization_id"}


async def test_pdf_page_link(h):
    from fpdf import FPDF
    await h.call("POST", h.base, h.start, 201)
    pdf = FPDF()
    pdf.set_font("Helvetica", size=18)
    pdf.add_page()
    pdf.text(20, 40, "First page")
    pdf.add_page()
    pdf.add_page()
    pdf.text(20, 40, "Courier signature")
    doc = uid()
    response = await h.client.post(f"/api/review-desk/matters/{h.case}/uploads", headers=h.tokens["owner"],
        files={"file": ("notice.pdf", bytes(pdf.output()))},
        data=dict(upload_id=doc, ocr="none", language="eng", acknowledge_matter_sharing="true"))
    assert response.status_code == 201
    p = await h.call("POST", "/sources/preview", dict(origin="upload", source_id=doc))
    start = p["text"].index("Courier signature")
    source = dict(origin="upload", source_id=doc, start=start, end=start+17, token=p["token"])
    ref = await h.call("POST", "/references", dict(h.manual, source=source, kind="record",
                                                    quote="Courier signature"), 201)
    assert ref["source"]["pages"] == [3] and ref["source"]["needs_review_pages"] == [2]


@pytest.mark.parametrize("outcome", ["ready", "invented", "unknown", "dismiss", "expired", "revoked"])
async def test_provider_scope_and_late_results(h, monkeypatch, outcome):
    h.actor = "editor"
    await h.call("POST", h.base, h.start, 201)
    ref = await h.call("POST", "/references", h.manual, 201)
    disabled = await h.challenge("model", [ref["id"]])
    await h.call("POST", "/followups", disabled, 409)
    calls, entered, release = [], asyncio.Event(), asyncio.Event()

    async def fake(**kwargs):
        calls.append(json.loads(kwargs["messages"][1]["content"]))
        entered.set()
        await release.wait()
        anchor = dict(label="R9" if outcome == "unknown" else "R1",
                      quote="An invented citation" if outcome == "invented" else QUOTE)
        raw = json.dumps(dict(angle="distinguish", anchors=[anchor]))
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=raw))])

    monkeypatch.setitem(sys.modules, "litellm", SimpleNamespace(acompletion=fake))
    monkeypatch.setattr(get_settings(), "hearing_adaptive_enabled", True)
    monkeypatch.setattr(get_settings(), "hearing_adaptive_model", "openai/synthetic")
    monkeypatch.setattr(get_settings(), "openai_api_key", "synthetic")
    req = await h.challenge("model", [ref["id"]])
    await h.call("POST", "/followups", dict(req, acknowledge_provider=False), 422)
    await h.call("POST", "/followups", dict(req, token="0"*64), 409)
    task = asyncio.create_task(h.call("POST", "/followups", req, 201))
    try:
        await asyncio.wait_for(entered.wait(), 8)
        assert len(calls) == 1 and "Private" not in json.dumps(calls)
        assert (await h.call("POST", "/followups", req, 201))["state"] == "pending"
        await h.call("POST", "/turns", turn(1), 409)
        if outcome == "dismiss":
            await h.call("POST", "/followups/" + req["request_id"] + "/dismiss")
        elif outcome == "expired":
            async with h.factory.begin() as db:
                await db.execute(update(HearingFollowup).where(HearingFollowup.id == UUID(req["request_id"]))
                                 .values(created_at=datetime.now(timezone.utc) - timedelta(minutes=3)))
        elif outcome == "revoked":
            async with h.factory.begin() as db:
                await db.execute(delete(CaseShare).where(CaseShare.grantee_user_id == UUID(h.ids["editor"])))
    finally:
        release.set()
        await asyncio.wait_for(task, 8)
    assert len(calls) == 1
    if outcome == "revoked":
        await h.call("GET", "/followups/current", status=(403, 404))
        async with h.factory.begin() as db:
            assert (await db.get(HearingFollowup, UUID(req["request_id"]))).state == "pending"
        return
    job = (await h.call("GET", "/followups/current"))["followup"]
    if outcome == "ready":
        assert job["state"] == "ready" and job["challenge"]["anchors"][0]["quote"] == QUOTE
    elif outcome == "dismiss":
        assert job is None
        await h.call("POST", "/turns", turn(1), 201)
    else:
        assert job["state"] == "failed" and not job["challenge"]
        assert "invented citation" not in json.dumps(job)


@pytest.mark.parametrize("answer", [
    "The courier recorded delivery on 2026-12-10.",
    "The clerk issued notice on 12 December 2026.",
    "The courier recorded delivery on 2026-02-30.",
    "The courier recorded delivery on 2026-12-11 or 2026-12-10.",
    "The courier recorded delivery on 11/12/2026.",
])
def test_avoid_unfounded_discrepancies(answer):
    ref = dict(id="r", number=1, kind="record", quote=RECORD, stance="supporting", source={})
    saved = dict(number=3, action="answer", answer=answer, reference_ids=["r"])
    report = hearing_debrief.build(dict(finished=True, mode="bench", version=6, references=[ref], turns=[saved]))
    assert not any(f["kind"] == "date" for f in report["findings"])
