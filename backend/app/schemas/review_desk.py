"""Bounded private reviews, explicit provider runs and human decisions."""
from uuid import UUID
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class StrictBody(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class ReviewQuestion(StrictBody):
    id: UUID
    label: str = Field(min_length=1, max_length=100)
    prompt: str = Field(min_length=1, max_length=2000)
    answer_type: Literal["text", "yes_no", "date", "amount"] = "text"


class ReviewContent(StrictBody):
    title: str = Field(min_length=1, max_length=200)
    purpose: str = Field(default="", max_length=6000)
    questions: list[ReviewQuestion] = Field(default_factory=list, max_length=20)

    @model_validator(mode="after")
    def unique_questions(self):
        if len({q.id for q in self.questions}) != len(self.questions):
            raise ValueError("Question identifiers must be unique within a review")
        return self


class ReviewCreate(StrictBody):
    id: UUID
    content: ReviewContent


class ExportScope(StrictBody):
    version: int = Field(ge=1)
    grid: bool
    chronology: bool
    generated_run_id: UUID | None = None

    @model_validator(mode="after")
    def selected(self):
        if not (self.grid or self.chronology or self.generated_run_id):
            raise ValueError("Select at least one section")
        return self


class ExportRequest(ExportScope):
    token: str = Field(pattern=r"^[0-9a-f]{64}$")
    acknowledge_review: Literal[True]


class ReviewSave(StrictBody):
    request_id: UUID
    version: int = Field(ge=1)
    content: ReviewContent
    archived: bool = False


class ReviewSourceAttach(StrictBody):
    request_id: UUID
    version: int = Field(ge=1)
    source_document_id: UUID
    source_token: str = Field(pattern=r"^[0-9a-f]{64}$")
    acknowledge_retention: bool


class CellCitation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    start: int = Field(ge=0, le=200000)
    end: int = Field(gt=0, le=200000)
    quote: str = Field(min_length=1, max_length=2000)

    @model_validator(mode="after")
    def span(self):
        if self.end - self.start != len(self.quote):
            raise ValueError("Citation offsets must match the exact quotation")
        return self


class CellSave(StrictBody):
    request_id: UUID
    version: int = Field(ge=1)
    status: Literal["answered", "not_found", "not_applicable", "unanswered"]
    answer: str = Field(default="", max_length=5000)
    notes: str = Field(default="", max_length=3000)
    citations: list[CellCitation] = Field(default_factory=list, max_length=3)
    acknowledge_review: bool

    @model_validator(mode="after")
    def answer_state(self):
        if self.status == "answered" and not self.answer:
            raise ValueError("Enter an answer or select another answer state")
        if self.status != "answered" and self.answer:
            raise ValueError("Only answered cells may contain an answer; use reviewer notes otherwise")
        if self.status == "unanswered" and (self.notes or self.citations):
            raise ValueError("Clearing a cell requires empty notes and citations")
        return self


class ReviewJobCreate(StrictBody):
    id: UUID
    version: int = Field(ge=1)
    source_ids: list[UUID] = Field(min_length=1, max_length=20)
    question_ids: list[UUID] = Field(min_length=1, max_length=20)
    acknowledge_scope: bool
    mode: Literal["evidence", "generated"] = "evidence"
    acknowledge_provider: bool = False
    provider_model: str = Field(default="", max_length=200)

    @model_validator(mode="after")
    def bounded_unique(self):
        if len(set(self.source_ids)) != len(self.source_ids) or len(set(self.question_ids)) != len(self.question_ids):
            raise ValueError("Select unique documents and questions")
        if len(self.source_ids) * len(self.question_ids) > 100:
            raise ValueError("Select at most 100 document/question pairs per run")
        return self


class ReviewJobRetry(StrictBody):
    id: UUID
    acknowledge_scope: bool
    acknowledge_provider: bool = False
    provider_model: str = Field(default="", max_length=200)


class ReviewDecisionSave(StrictBody):
    id: UUID
    version: int = Field(ge=1)
    decision_version: int = Field(ge=0)
    status: Literal["accepted", "rejected", "needs_review"]
    answer: str = Field(default="", max_length=5000)
    notes: str = Field(default="", max_length=3000)
    citation_ids: list[Annotated[str, Field(pattern=r"^C(?:[1-9]|1[0-2])$")]] = Field(default_factory=list, max_length=12)
    acknowledge_review: bool

    @model_validator(mode="after")
    def decision_content(self):
        if self.status == "accepted" and (not self.answer.strip() or not self.citation_ids):
            raise ValueError("Accepting requires a reviewed answer and supporting excerpts")
        if self.status != "accepted" and (self.answer or self.citation_ids):
            raise ValueError("Only accepted decisions store an answer and selected excerpts")
        if len(set(self.citation_ids)) != len(self.citation_ids):
            raise ValueError("Select unique citations")
        return self
