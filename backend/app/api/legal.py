from fastapi import APIRouter, Depends, Query

from app.api.deps import CurrentUser, DbSession, enforce_rate_limit
from app.legal.retrieval import hybrid_search, index_status
from app.schemas.legal import LegalSearchRequest, LegalSearchResponse
from app.services.statute_map import lookup_code_map

router = APIRouter(prefix="/legal", tags=["legal"])


@router.get("/retrieval-status")
async def retrieval_status(user: CurrentUser, db: DbSession) -> dict:
    """Public-law corpus diagnostics only; never organization document counts."""
    return await index_status(db)


@router.post("/search", response_model=LegalSearchResponse)
async def search_legal(
    body: LegalSearchRequest,
    user: CurrentUser,
    db: DbSession,
    _: None = Depends(enforce_rate_limit),
) -> LegalSearchResponse:
    return await hybrid_search(db, body)


@router.get("/code-map")
async def code_map(
    user: CurrentUser,
    db: DbSession,
    ref: str | None = Query(default=None),
    _: None = Depends(enforce_rate_limit),
) -> dict:
    entries = await lookup_code_map(db, ref)
    return {"ref": ref, "entries": entries}
