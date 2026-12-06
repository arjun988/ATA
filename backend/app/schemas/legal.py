from datetime import date
from typing import Any, Optional
from uuid import UUID

from pydantic import BaseModel, Field


class LegalDocumentOut(BaseModel):
    id: UUID
    title: str
    source_url: str
    source_authority: str
    jurisdiction: str
    document_type: str
    publication_date: Optional[date] = None
    effective_date: Optional[date] = None
    version_info: Optional[str] = None
    provisions: list[Any] = Field(default_factory=list)

    model_config = {"from_attributes": True}


class LegalSearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=1000)
    jurisdiction: Optional[str] = None
    court: Optional[str] = None
    document_type: Optional[str] = None
    limit: int = Field(default=10, ge=1, le=50)


class LegalSearchHit(BaseModel):
    document: LegalDocumentOut
    chunk_id: UUID
    provision_ref: Optional[str] = None
    snippet: str
    score: float
    is_retrieved_source: bool = True


class LegalSearchResponse(BaseModel):
    query: str
    hits: list[LegalSearchHit]
    uncertainty: Optional[str] = None
    retrieval_mode: str = "keyword"
    embedding_status: str = "disabled"
    embedding_profile: Optional[str] = None
