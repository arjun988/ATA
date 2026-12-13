"""Vault 0: controlled provider contracts and real PostgreSQL retrieval checks."""
import json
import math
import os
from types import SimpleNamespace
from uuid import uuid4

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.config import get_settings
from app.legal import embeddings as emb, retrieval
from app.legal.keywords import keyword_score
from app.models.legal import LegalChunk, LegalDocument
from app.schemas.legal import LegalSearchRequest
from app.scripts import ingest_statutes, reindex_legal
from app.services import vault_rag
from test_cockpit_regression import cockpit  # Shared disposable organization/matter fixture.

VECTOR = [1.0] + [0.0] * 383


def configured(monkeypatch):
    monkeypatch.setattr(get_settings(), "embedding_provider", "gemini")
    monkeypatch.setattr(get_settings(), "gemini_api_key", "synthetic-test-key")


def metadata(content):
    return {"embedding_profile": emb.PROFILE_ID, "embedding_content_sha256": emb.content_digest(content),
            "embedding_task": "RETRIEVAL_DOCUMENT"}


async def test_embeddings_require_separate_opt_in(monkeypatch):
    monkeypatch.setattr(get_settings(), "gemini_api_key", "synthetic-test-key")
    with pytest.raises(emb.EmbeddingUnavailable, match="disabled"):
        await emb.embed_text_async("text")
    monkeypatch.setattr(get_settings(), "embedding_provider", "gemini")
    monkeypatch.setattr(get_settings(), "gemini_api_key", "")
    with pytest.raises(emb.EmbeddingUnavailable, match="missing_key"):
        emb.embed_text("text")


@pytest.mark.parametrize("task", ["RETRIEVAL_QUERY", "RETRIEVAL_DOCUMENT"])
async def test_provider_request_contract(monkeypatch, task):
    configured(monkeypatch)
    def handler(request):
        body = json.loads(request.content)
        assert request.url == emb.ENDPOINT
        assert request.headers["x-goog-api-key"] == "synthetic-test-key"
        assert body == {"model": "models/gemini-embedding-001", "content": {"parts": [{"text": "न्याय"}]},
                        "taskType": task, "outputDimensionality": 384}
        return httpx.Response(200, json={"embedding": {"values": [2.0] * 384}})
    client = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kw: client(transport=httpx.MockTransport(handler), **kw))
    result = await emb.embed_text_async("  न्याय  ", task=task)
    assert len(result) == 384 and math.isclose(sum(v * v for v in result), 1.0)


@pytest.mark.parametrize("values", [None, [], [0.0] * 384, [1.0] * 383, [1.0] * 385,
                                    [float("nan")] * 384, [float("inf")] * 384, [True] * 384, ["1"] * 384])
def test_vectors_are_never_padded_projected_or_fabricated(values):
    with pytest.raises(emb.EmbeddingUnavailable, match="invalid_vector"):
        emb.normalize_vector(values)


@pytest.mark.parametrize("response", [httpx.Response(429, text="secret provider body"),
    httpx.Response(200, json={}), httpx.Response(200, text="invalid JSON")])
def test_provider_failure_is_explicit_and_redacted(response):
    with pytest.raises(emb.EmbeddingUnavailable) as error:
        emb._response(response)
    assert "secret" not in str(error.value)


async def test_timeout_has_no_hash_fallback(monkeypatch):
    configured(monkeypatch)
    def handler(request):
        raise httpx.ReadTimeout("sensitive text/key must not appear", request=request)
    client = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kw: client(transport=httpx.MockTransport(handler), **kw))
    with pytest.raises(emb.EmbeddingUnavailable, match="transport_error") as error:
        await emb.embed_text_async("private input")
    assert "sensitive" not in str(error.value)


@pytest.mark.parametrize("change", [{}, {"embedding_profile": "legacy"},
    {"embedding_task": "RETRIEVAL_QUERY"}, {"embedding_content_sha256": "stale"}])
def test_index_provenance_required(change):
    row = SimpleNamespace(content="source", embedding=VECTOR, meta=change)
    assert emb.compatible_vector(row) is None
    row.meta = metadata("source")
    assert emb.compatible_vector(row) == VECTOR
    row.content = "edited source"
    assert emb.compatible_vector(row) is None


def test_multilingual_keyword_matching_and_no_random_hits():
    assert keyword_score("न्याय मजदूरी", "मजदूरी और न्याय") == 1
    assert keyword_score("தமிழ்", "தமிழ் ஆவணம்") == 1
    assert keyword_score("What are my unpaid wages?", "unpaid wages") == 1
    assert keyword_score("quasar", "rent contract") == 0


@pytest_asyncio.fixture
async def index_factory():
    url = os.environ.get("ORG_TEST_DATABASE_URL", "")
    if not url:
        pytest.skip("Requires isolated ORG_TEST_DATABASE_URL")
    assert url.rsplit("/", 1)[-1].startswith("ata_org_test_"), "Refusing a non-test database"
    engine = create_async_engine(url)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with engine.begin() as conn:
        await conn.execute(text("TRUNCATE legal_documents CASCADE"))
    try:
        yield factory
    finally:
        await engine.dispose()


async def seed_chunks(factory):
    async with factory() as db:
        document = LegalDocument(title="Synthetic statute", source_url="https://example.com/source",
            source_authority="Test court", jurisdiction="India", document_type="statute")
        db.add(document)
        await db.flush()
        rows = [LegalChunk(document_id=document.id, content="unpaid wages", embedding=VECTOR, meta={}),
                LegalChunk(document_id=document.id, content="compensation entitlement", embedding=VECTOR,
                           meta=metadata("compensation entitlement")),
                LegalChunk(document_id=document.id, content="unrelated vegetables", embedding=VECTOR, meta={})]
        db.add_all(rows)
        await db.commit()
        return [row.id for row in rows]


async def test_keyword_fallback_never_ranks_legacy_vectors(index_factory):
    ids = await seed_chunks(index_factory)
    async with index_factory() as db:
        result = await retrieval.hybrid_search(db, LegalSearchRequest(query="unpaid wages"))
        assert result.retrieval_mode == "keyword" and result.embedding_status == "disabled"
        assert [hit.chunk_id for hit in result.hits] == [ids[0]]
        assert (await retrieval.hybrid_search(db, LegalSearchRequest(query="quasar"))).hits == []
        status = await retrieval.index_status(db)
        assert status["stored_vectors"] == 3 and status["legacy_or_other_vectors"] == 2


async def test_hybrid_excludes_unknown_and_stale_vectors(index_factory, monkeypatch):
    configured(monkeypatch)
    ids = await seed_chunks(index_factory)
    async def query(value, *, task):
        assert task == "RETRIEVAL_QUERY"
        return VECTOR
    monkeypatch.setattr(retrieval, "embed_text_async", query)
    async with index_factory() as db:
        result = await retrieval.hybrid_search(db, LegalSearchRequest(query="unpaid wages"))
        assert result.retrieval_mode == "hybrid"
        assert {hit.chunk_id for hit in result.hits} == {ids[0], ids[1]}
        row = await db.get(LegalChunk, ids[1])
        row.content = "modified source"
        await db.commit()
        result = await retrieval.hybrid_search(db, LegalSearchRequest(query="quasar"))
        assert result.hits == [] and result.embedding_status == "index_unavailable"


async def test_provider_failure_keeps_keyword_results(index_factory, monkeypatch):
    configured(monkeypatch)
    ids = await seed_chunks(index_factory)
    async def fail(*args, **kwargs):
        raise emb.EmbeddingUnavailable("provider_rejected")
    monkeypatch.setattr(retrieval, "embed_text_async", fail)
    async with index_factory() as db:
        result = await retrieval.hybrid_search(db, LegalSearchRequest(query="unpaid wages"))
        assert result.embedding_status == "provider_rejected"
        assert [hit.chunk_id for hit in result.hits] == [ids[0]]


async def test_vector_sql_error_does_not_abort_keyword_transaction(index_factory, monkeypatch):
    configured(monkeypatch)
    ids = await seed_chunks(index_factory)
    async def query(*args, **kwargs): return VECTOR
    monkeypatch.setattr(retrieval, "embed_text_async", query)
    async with index_factory() as db:
        execute = db.execute
        async def fail_vector(stmt, *args, **kwargs):
            if "<=>" in str(stmt):
                return await execute(text("SELECT 1 / 0"))
            return await execute(stmt, *args, **kwargs)
        monkeypatch.setattr(db, "execute", fail_vector)
        result = await retrieval.hybrid_search(db, LegalSearchRequest(query="unpaid wages"))
        assert result.embedding_status == "vector_query_failed"
        assert [hit.chunk_id for hit in result.hits] == [ids[0]]
        assert await db.scalar(text("SELECT 1")) == 1


async def test_no_query_call_without_tagged_index(index_factory, monkeypatch):
    configured(monkeypatch)
    async def forbidden(*args, **kwargs): raise AssertionError("No query embedding should be requested")
    monkeypatch.setattr(retrieval, "embed_text_async", forbidden)
    async with index_factory() as db:
        result = await retrieval.hybrid_search(db, LegalSearchRequest(query="wages"))
        assert result.embedding_status == "index_unavailable"


async def test_reindex_plan_apply_and_repeat_preserve_ids(index_factory, monkeypatch):
    ids = await seed_chunks(index_factory)
    async def controlled(*args, **kwargs): return VECTOR
    monkeypatch.setattr(reindex_legal, "embed_text_async", controlled)
    plan = await reindex_legal.reindex(index_factory, limit=1)
    assert plan["pending"] == 2 and plan["updated"] == 0 and plan["batch_size"] == 1
    configured(monkeypatch)
    assert (await reindex_legal.reindex(index_factory))["updated"] == 0
    assert (await reindex_legal.reindex(index_factory, apply=True))["updated"] == 2
    assert (await reindex_legal.reindex(index_factory, apply=True))["updated"] == 0
    async with index_factory() as db:
        rows = (await db.scalars(select(LegalChunk))).all()
        assert {row.id for row in rows} == set(ids)
        assert all(emb.compatible_vector(row) is not None for row in rows)


async def test_failed_reindex_batch_leaves_old_vectors(index_factory, monkeypatch):
    configured(monkeypatch)
    ids = await seed_chunks(index_factory)
    calls = 0
    async def fail_second(*args, **kwargs):
        nonlocal calls
        calls += 1
        if calls == 2: raise emb.EmbeddingUnavailable("transport_error")
        return VECTOR
    monkeypatch.setattr(reindex_legal, "embed_text_async", fail_second)
    with pytest.raises(emb.EmbeddingUnavailable):
        await reindex_legal.reindex(index_factory, apply=True)
    async with index_factory() as db:
        assert (await db.get(LegalChunk, ids[0])).meta == {}
        assert (await db.get(LegalChunk, ids[2])).meta == {}


async def test_source_change_during_reindex_aborts_batch(index_factory, monkeypatch):
    configured(monkeypatch)
    ids = await seed_chunks(index_factory)
    async def edit_source(*args, **kwargs):
        async with index_factory() as db:
            row = await db.get(LegalChunk, ids[0])
            row.content = "Changed while embedding"
            await db.commit()
        return VECTOR
    monkeypatch.setattr(reindex_legal, "embed_text_async", edit_source)
    with pytest.raises(emb.EmbeddingUnavailable, match="source_changed"):
        await reindex_legal.reindex(index_factory, apply=True)
    async with index_factory() as db:
        assert (await db.get(LegalChunk, ids[2])).meta == {}


async def test_startup_seed_preserves_existing_chunks(index_factory, monkeypatch):
    monkeypatch.setattr(ingest_statutes, "AsyncSessionLocal", index_factory)
    await ingest_statutes.ingest()
    async with index_factory() as db:
        rows = (await db.scalars(select(LegalChunk).order_by(LegalChunk.id))).all()
        assert rows and all(row.embedding is None for row in rows)
        rows[0].embedding = VECTOR
        rows[0].meta = {"legacy_marker": "preserve"}
        rows[0].content = "Preserve this existing source"
        await db.commit()
        before = [(row.id, row.content, row.meta, list(row.embedding) if row.embedding is not None else None) for row in rows]
    await ingest_statutes.ingest()
    async with index_factory() as db:
        rows = (await db.scalars(select(LegalChunk).order_by(LegalChunk.id))).all()
        assert [(row.id, row.content, row.meta, list(row.embedding) if row.embedding is not None else None) for row in rows] == before


async def test_matter_retrieval_filters_before_decryption(monkeypatch):
    from app.services.case_access import AccessGrant
    allowed = SimpleNamespace(id=uuid4(), filename="allowed.txt", version=2)
    private = SimpleNamespace(id=uuid4(), filename="private.txt", version=1)
    class Result:
        def scalars(self): return self
        def all(self): return [allowed, private]
    class DB:
        async def execute(self, *args): return Result()
    async def filtered(db, case, docs, grant):
        assert grant.folder_id
        return [allowed]
    def plain(doc):
        assert doc is allowed, "Private text must never be decrypted or sent to a provider"
        return "unpaid wages मजदूरी"
    monkeypatch.setattr(vault_rag, "filter_documents_async", filtered)
    monkeypatch.setattr(vault_rag, "plain_document_text", plain)
    result = await vault_rag.retrieve_matter_chunks(DB(), case_id=uuid4(), question="मजदूरी",
        grant=AccessGrant(role="viewer", folder_id=uuid4()))
    assert len(result) == 1 and result[0]["document_id"] == str(allowed.id)
    assert result[0]["retrieval_mode"] == "keyword" and result[0]["document_version"] == 2
    assert await vault_rag.retrieve_matter_chunks(DB(), case_id=uuid4(), question="wages") == []
    assert "not semantic search" in vault_rag.format_rag_block(result)


@pytest.mark.parametrize("question", ["wages", "quasar"])
async def test_folder_scoped_context_and_sources_cannot_leak_other_documents(cockpit, monkeypatch, question):
    from uuid import UUID
    from fastapi import HTTPException
    from app.api import intelligence, matter
    from app.models.case import Case, CaseFolder
    from app.models.research import UploadedDocument
    from app.models.user import User
    from app.services.crypto_at_rest import encrypt_text
    from app.services.case_access import get_access_grant
    h = cockpit
    async with h.factory() as db:
        folder = await db.scalar(select(CaseFolder).where(CaseFolder.case_id == UUID(h.case)))
        case = await db.get(Case, UUID(h.case))
        case.summary = "SECRET_MATTER_SUMMARY"
        case.strategy = "SECRET_MATTER_STRATEGY"
        allowed = UploadedDocument(user_id=UUID(h.ids["owner"]), case_id=case.id, folder_id=folder.id,
            filename="allowed.txt", content_type="text/plain", storage_path="synthetic-only",
            extracted_text=encrypt_text("unpaid wages allowed"), analysis={"provisions": [{"ref": "ALLOWED_REFERENCE"}]})
        private = UploadedDocument(user_id=UUID(h.ids["owner"]), case_id=case.id,
            filename="private.txt", content_type="text/plain", storage_path="synthetic-only",
            extracted_text=encrypt_text("SECRET_DOCUMENT wages"), analysis={"provisions": [{"ref": "SECRET_REFERENCE"}]})
        db.add_all([allowed, private])
        await db.commit()
        user = await db.get(User, UUID(h.ids["folder"]))
        grant = await get_access_grant(db, user.id, case.id)
        chunks = await vault_rag.retrieve_matter_chunks(db, case_id=case.id, question="wages", grant=grant)
        assert [chunk["document_id"] for chunk in chunks] == [str(allowed.id)]
        with pytest.raises(HTTPException) as error:
            await intelligence._owned_doc_text(db, user.id, private.id, case.id)
        assert error.value.status_code == 404
        assert (await intelligence._owned_doc_text(db, user.id, allowed.id, case.id))[1] == "unpaid wages allowed"
        _, context = await intelligence._case_matter_text(db, user.id, case.id, question)
        assert "SECRET" not in context
        async def controlled_answer(**kwargs): return kwargs
        monkeypatch.setattr(matter, "ask_matter", controlled_answer)
        result = await matter.ask_case(case.id, matter.AskIn(question=question), user, db)
        assert "SECRET" not in json.dumps(result)
        assert result["sources"][0]["title"] == "ALLOWED_REFERENCE"
        assert "allowed" in result["matter_block"]
        async def revoked(*args): return None
        monkeypatch.setattr(intelligence, "get_access_grant", revoked)
        with pytest.raises(HTTPException) as revoked_error:
            await intelligence._case_matter_text(db, user.id, case.id, question)
        assert revoked_error.value.status_code == 404
