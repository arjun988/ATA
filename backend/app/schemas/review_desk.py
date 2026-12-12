"""Bounded manual review contracts. Answers and provider runs belong to later phases."""
from uuid import UUID
from typing import Literal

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
