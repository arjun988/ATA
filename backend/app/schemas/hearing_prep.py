from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class HearingBody(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class HearingStart(HearingBody):
    id: UUID
    title: str = Field(min_length=1, max_length=160)
    mode: Literal["bench", "opposing"]
    representing: str = Field(min_length=1, max_length=120)
    issue: str = Field(min_length=1, max_length=800)
    relief: str = Field(min_length=1, max_length=800)
    outline: str = Field(default="", max_length=6000)


class HearingReply(HearingBody):
    request_id: UUID
    version: int = Field(ge=1)
    action: Literal["answer", "skip"]
    answer: str = Field(default="", max_length=6000)
    reference_ids: list[UUID] = Field(default_factory=list, max_length=6)
    origin: Literal["typed", "voice_assisted"] = "typed"
    reviewed_dictation: bool = Field(default=False, strict=True)
    interruption: str | None = Field(default=None, min_length=1, max_length=500)
    followup_id: UUID | None = None

    @model_validator(mode="after")
    def check_answer(self):
        if (self.action == "answer") != bool(self.answer):
            raise ValueError("Enter a response to answer, or leave it empty to skip")
        if self.action == "skip" and self.reference_ids:
            raise ValueError("Skipped questions cannot cite passages")
        if len(set(self.reference_ids)) != len(self.reference_ids):
            raise ValueError("Select each passage only once")
        if self.origin == "voice_assisted" and (self.action != "answer" or not self.reviewed_dictation):
            raise ValueError("Review the dictated response before saving")
        if self.origin == "typed" and self.reviewed_dictation:
            raise ValueError("Dictation review applies only to voice-assisted answers")
        return self


class FollowupScope(HearingBody):
    version: int = Field(ge=1)
    mode: Literal["local", "model"]
    reference_ids: list[UUID] = Field(default_factory=list, max_length=3)
    turn_ids: list[UUID] = Field(default_factory=list, max_length=2)

    @model_validator(mode="after")
    def unique_sources(self):
        if not self.reference_ids and not self.turn_ids:
            raise ValueError("Select at least one retained passage or earlier answer")
        for ids in (self.reference_ids, self.turn_ids):
            if len(set(ids)) != len(ids):
                raise ValueError("Select each source once")
        return self


class FollowupCreate(FollowupScope):
    request_id: UUID
    token: str = Field(pattern=r"^[0-9a-f]{64}$")
    model: str = Field(default="", max_length=200)
    acknowledge_scope: bool = Field(strict=True)
    acknowledge_provider: bool = Field(default=False, strict=True)


class HearingSourceSearch(HearingBody):
    origin: Literal["upload", "library"]
    query: str = Field(default="", max_length=160)
    offset: int = Field(default=0, ge=0)


class HearingSource(HearingBody):
    origin: Literal["upload", "library"]
    source_id: UUID


class HearingSelection(HearingSource):
    token: str = Field(pattern=r"^[0-9a-f]{64}$")
    start: int = Field(ge=0, lt=200000)
    end: int = Field(gt=0, le=200000)


class ManualAuthority(HearingBody):
    origin: Literal["manual"]
    title: str = Field(min_length=1, max_length=500)
    citation: str = Field(min_length=1, max_length=500)


class HearingReferenceCreate(HearingBody):
    request_id: UUID
    version: int = Field(ge=1)
    source: HearingSelection | ManualAuthority = Field(discriminator="origin")
    kind: Literal["record", "authority"]
    stance: Literal["supporting", "adverse", "context"]
    note: str = Field(default="", max_length=1000)
    # Preserve boundary spaces and line breaks for an exact source comparison.
    quote: str = Field(min_length=1, max_length=3000)
    acknowledge_retention: Literal[True]

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False)

    @model_validator(mode="after")
    def validate_passage(self):
        if not self.quote.strip():
            raise ValueError("Select a non-empty excerpt")
        if self.kind == "record" and self.source.origin != "upload":
            raise ValueError("Only a matter upload can be a record passage")
        if isinstance(self.source, HearingSelection) and self.source.end - self.source.start != len(self.quote):
            raise ValueError("Selected text does not match the character range")
        return self
