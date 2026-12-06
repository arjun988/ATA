"""Research hub + document intelligence endpoints (Harvey-class capabilities)."""

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession, enforce_rate_limit
from app.models.case import Case
from app.models.research import UploadedDocument
from app.services import deep_research as research_svc
from app.services import doc_intelligence as intel_svc
from app.services import drafting as drafting_svc
from app.services.case_access import filter_documents_async, get_access_grant, require_case_access
from app.services.crypto_at_rest import plain_document_text
from app.services.playbooks import get_playbook, list_playbooks, run_playbook_on_case
from app.services.vault_rag import format_rag_block, retrieve_matter_chunks

router = APIRouter(prefix="/intelligence", tags=["intelligence"])


class DeepResearchRequest(BaseModel):
    query: str = Field(min_length=3, max_length=4000)
    jurisdiction: str | None = None
    include_web: bool = True


class PrecedentRequest(BaseModel):
    facts: str = Field(min_length=10, max_length=20000)
    issue: str | None = None
    jurisdiction: str | None = None


class TreatmentRequest(BaseModel):
    citation: str = Field(min_length=3, max_length=500)
    proposition: str | None = None


class ContractReviewRequest(BaseModel):
    text: str | None = None
    document_id: UUID | None = None
    case_id: UUID | None = None
    focus: str | None = None


class CompareRequest(BaseModel):
    document_id_a: UUID
    document_id_b: UUID
    case_id: UUID | None = None


class ChronologyRequest(BaseModel):
    text: str | None = None
    document_id: UUID | None = None
    case_id: UUID | None = None


class DiligenceRequest(BaseModel):
    question: str = Field(min_length=3, max_length=4000)
    case_id: UUID


class DraftRequest(BaseModel):
    template_id: str
    facts: str = Field(min_length=5, max_length=20000)
    jurisdiction: str | None = None
    parties: dict[str, str] = Field(default_factory=dict)
    language: str = "en"
    extra_instructions: str | None = None
    case_id: UUID | None = None


async def _owned_doc_text(db, user_id: UUID, document_id: UUID, case_id: UUID | None = None) -> tuple[UploadedDocument, str]:
    q = select(UploadedDocument).where(UploadedDocument.id == document_id)
    if case_id:
        q = q.where(UploadedDocument.case_id == case_id)
        await require_case_access(db, user_id, case_id, min_role="viewer")
    else:
        q = q.where(UploadedDocument.user_id == user_id)
    doc = (await db.execute(q)).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if doc.case_id and not case_id:
        await require_case_access(db, user_id, doc.case_id, min_role="viewer")
    if doc.case_id:
        grant = await get_access_grant(db, user_id, doc.case_id)
        if not grant or not await filter_documents_async(db, doc.case_id, [doc], grant):
            raise HTTPException(status_code=404, detail="Document not found")
    return doc, plain_document_text(doc)


async def _case_matter_text(db, user_id: UUID, case_id: UUID, question: str | None = None) -> tuple[Case, str]:
    case = await require_case_access(db, user_id, case_id, min_role="viewer")
    grant = await get_access_grant(db, user_id, case_id)
    if grant is None:
        raise HTTPException(status_code=404, detail="Case not found")
    if question:
        chunks = await retrieve_matter_chunks(db, case_id=case_id, question=question, grant=grant, top_k=10)
        if chunks:
            return case, format_rag_block(chunks)
    docs = (
        await db.execute(
            select(UploadedDocument)
            .where(UploadedDocument.case_id == case_id)
            .order_by(UploadedDocument.created_at.desc())
        )
    ).scalars().all()
    docs = await filter_documents_async(db, case_id, list(docs), grant)
    blocks = []
    for d in docs:
        body = plain_document_text(d)
        blocks.append(f"### {d.filename}\n{body[:4000]}")
    note = "No keyword matches; the following is bounded authorized context, not semantic retrieval.\n" if question else ""
    return case, note + "\n\n".join(blocks)[:24000]


@router.post("/research")
async def deep_research_endpoint(
    body: DeepResearchRequest,
    user: CurrentUser,
    db: DbSession,
    _: None = Depends(enforce_rate_limit),
) -> dict:
    return await research_svc.deep_research(
        body.query, jurisdiction=body.jurisdiction, db=db, include_web=body.include_web
    )


@router.post("/precedents")
async def precedents_endpoint(
    body: PrecedentRequest,
    user: CurrentUser,
    db: DbSession,
    _: None = Depends(enforce_rate_limit),
) -> dict:
    return await research_svc.find_precedents(
        body.facts, jurisdiction=body.jurisdiction, issue=body.issue, db=db
    )


@router.post("/treatment")
async def treatment_endpoint(
    body: TreatmentRequest,
    user: CurrentUser,
    db: DbSession,
    _: None = Depends(enforce_rate_limit),
) -> dict:
    return await research_svc.treatment_check(
        body.citation, proposition=body.proposition, db=db
    )


@router.get("/playbooks")
async def playbooks_list(user: CurrentUser) -> list[dict]:
    return list_playbooks()


@router.get("/playbooks/{playbook_id}")
async def playbooks_get(playbook_id: str, user: CurrentUser) -> dict:
    pb = get_playbook(playbook_id)
    if not pb:
        raise HTTPException(status_code=404, detail="Playbook not found")
    return pb


class PlaybookRunRequest(BaseModel):
    case_id: UUID


@router.post("/playbooks/{playbook_id}/run")
async def playbooks_run(
    playbook_id: str,
    body: PlaybookRunRequest,
    user: CurrentUser,
    db: DbSession,
    _: None = Depends(enforce_rate_limit),
) -> dict:
    await require_case_access(db, user.id, body.case_id, min_role="editor")
    try:
        return await run_playbook_on_case(db, case_id=body.case_id, playbook_id=playbook_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/draft-templates")
async def draft_templates(user: CurrentUser) -> list[dict]:
    return drafting_svc.list_templates()


@router.post("/draft")
async def draft_endpoint(
    body: DraftRequest,
    user: CurrentUser,
    db: DbSession,
    _: None = Depends(enforce_rate_limit),
) -> dict:
    facts = body.facts
    jurisdiction = body.jurisdiction
    if body.case_id:
        case, matter = await _case_matter_text(db, user.id, body.case_id)
        jurisdiction = jurisdiction or case.jurisdiction
        facts = f"{facts}\n\nCase materials:\n{matter[:8000]}"
    try:
        return await drafting_svc.draft_document(
            body.template_id,
            facts=facts,
            jurisdiction=jurisdiction,
            parties=body.parties,
            language=body.language,
            extra_instructions=body.extra_instructions,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/contract-review")
async def contract_review_endpoint(
    body: ContractReviewRequest,
    user: CurrentUser,
    db: DbSession,
    _: None = Depends(enforce_rate_limit),
) -> dict:
    text = body.text or ""
    if body.document_id:
        _, text = await _owned_doc_text(db, user.id, body.document_id, body.case_id)
    if not text.strip():
        raise HTTPException(status_code=400, detail="Provide text or document_id with extracted content")
    await db.commit()
    result = await intel_svc.contract_review(text, focus=body.focus)
    # Attach OOXML redline bytes as base64 for first suggested redline when present
    try:
        from base64 import b64encode

        from app.services.export_docs import build_redline_docx_bytes

        risks = result.get("risks") or result.get("findings") or []
        redlines = []
        for r in risks:
            if isinstance(r, dict) and r.get("suggested_redline") and r.get("clause_text"):
                raw = build_redline_docx_bytes(
                    title="A.T.A. redline",
                    original=str(r.get("clause_text") or ""),
                    revised=str(r.get("suggested_redline") or ""),
                    rationale=str(r.get("risk") or r.get("issue") or ""),
                )
                redlines.append(
                    {
                        "filename": "ata-redline.docx",
                        "content_base64": b64encode(raw).decode("ascii"),
                    }
                )
                break
        if redlines:
            result["redline_docx"] = redlines[0]
    except Exception:
        pass
    return result


@router.post("/clauses/extract")
async def clauses_extract(
    body: ContractReviewRequest,
    user: CurrentUser,
    db: DbSession,
    _: None = Depends(enforce_rate_limit),
) -> dict:
    text = body.text or ""
    if body.document_id:
        _, text = await _owned_doc_text(db, user.id, body.document_id, body.case_id)
    return await intel_svc.extract_clauses(text)


@router.post("/clauses/compare")
async def clauses_compare(
    body: CompareRequest,
    user: CurrentUser,
    db: DbSession,
    _: None = Depends(enforce_rate_limit),
) -> dict:
    doc_a, text_a = await _owned_doc_text(db, user.id, body.document_id_a, body.case_id)
    doc_b, text_b = await _owned_doc_text(db, user.id, body.document_id_b, body.case_id)
    return await intel_svc.compare_clauses(text_a, text_b, label_a=doc_a.filename, label_b=doc_b.filename)


@router.post("/chronology")
async def chronology_endpoint(
    body: ChronologyRequest,
    user: CurrentUser,
    db: DbSession,
    _: None = Depends(enforce_rate_limit),
) -> dict:
    text = body.text or ""
    if body.document_id:
        _, text = await _owned_doc_text(db, user.id, body.document_id, body.case_id)
    elif body.case_id:
        _, text = await _case_matter_text(db, user.id, body.case_id)
    if not text.strip():
        raise HTTPException(status_code=400, detail="No text available for chronology")
    return await intel_svc.extract_chronology(text)


@router.post("/diligence")
async def diligence_endpoint(
    body: DiligenceRequest,
    user: CurrentUser,
    db: DbSession,
    _: None = Depends(enforce_rate_limit),
) -> dict:
    case, matter = await _case_matter_text(db, user.id, body.case_id, question=body.question)
    if not matter.strip():
        raise HTTPException(status_code=400, detail="Upload documents to the case before diligence Q&A")
    await db.commit()
    return await intel_svc.diligence_qa(body.question, matter_text=matter, case_title=case.title)
