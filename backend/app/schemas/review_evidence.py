from datetime import date
from typing import Literal
from uuid import UUID
import re

from pydantic import Field, field_validator, model_validator
from app.schemas.review_desk import StrictBody, CellCitation


class EvidenceContent(StrictBody):
    kind: Literal["statement", "event", "discrepancy", "gap"]
    status: Literal["candidate", "confirmed", "dismissed"] = "candidate"
    title: str = Field(min_length=1, max_length=200)
    detail: str = Field(min_length=1, max_length=3000)
    topic: str = Field(default="", max_length=100)
    date_text: str = Field(default="", max_length=200)
    event_date: date | None = None
    date_precision: Literal["exact", "approximate", "unknown"] = "unknown"
    notes: str = Field(default="", max_length=3000)

    @field_validator("event_date", mode="before")
    @classmethod
    def explicit_date(cls, value):
        if value is not None and (not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value)):
            raise ValueError("Use an explicit YYYY-MM-DD date or leave it unknown")
        return value

    @model_validator(mode="after")
    def date_state(self):
        if self.kind != "event" and (self.event_date or self.date_text or self.date_precision != "unknown"):
            raise ValueError("Only events may have chronology dates")
        if (self.event_date is None) != (self.date_precision == "unknown"):
            raise ValueError("A dated event needs exact/approximate precision; undated events must use unknown")
        if self.event_date and not self.date_text:
            raise ValueError("Keep the source date wording or explain the date basis")
        return self


class EvidenceCitation(CellCitation):
    source_id: UUID


class EvidenceLink(StrictBody):
    entry_id: UUID
    revision: int = Field(ge=1)


class EvidenceBody(StrictBody):
    version: int = Field(ge=1)
    content: EvidenceContent
    citations: list[EvidenceCitation] = Field(default_factory=list, max_length=6)
    source_ids: list[UUID] = Field(default_factory=list, max_length=6)
    links: list[EvidenceLink] = Field(default_factory=list, max_length=4)
    acknowledge_review: bool

    @model_validator(mode="after")
    def references(self):
        if len(set(self.source_ids)) != len(self.source_ids):
            raise ValueError("Use unique related documents")
        locations = {(c.source_id, c.start, c.end) for c in self.citations}
        if len(locations) != len(self.citations) or len({r.entry_id for r in self.links}) != len(self.links):
            raise ValueError("Use unique source excerpts and linked records")
        if self.content.kind != "gap" and not self.citations:
            raise ValueError("A statement or event requires source evidence")
        if self.content.kind == "discrepancy" and len(locations) < 2:
            raise ValueError("A discrepancy requires at least two distinct source excerpts")
        return self


class EvidenceCreate(EvidenceBody):
    id: UUID
    candidate_key: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")
    candidate_source_ids: list[UUID] = Field(default_factory=list, max_length=5)


class EvidenceSave(EvidenceBody):
    request_id: UUID
    entry_version: int = Field(ge=1)


class EvidenceScan(StrictBody):
    version: int = Field(ge=1)
    source_ids: list[UUID] = Field(default_factory=list, max_length=5)

    @model_validator(mode="after")
    def unique(self):
        if len(set(self.source_ids)) != len(self.source_ids):
            raise ValueError("Select unique sources")
        return self
