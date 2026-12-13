"""Explicit, revision-checked Vault commands. Visibility cannot be widened by edit."""
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class Command(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class CollectionCreate(Command):
    id: UUID
    name: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=4000)
    visibility: Literal["private", "restricted", "organization"] = "private"


class Revision(Command):
    version: int = Field(ge=1)


class CollectionEdit(Revision):
    name: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=4000)


class ArchiveChange(Revision):
    archived: bool


class OwnerChange(Revision):
    user_id: UUID


class MemberChange(Revision):
    role: Literal["viewer", "editor"]


class MemberLookup(Command):
    email: EmailStr


class Publication(Command):
    version_id: UUID
    document_id: UUID
    expected_document_version: int = Field(ge=0)
    collection_version: int = Field(ge=1)
    source_document_id: UUID
    source_token: str = Field(pattern=r"^[a-f0-9]{64}$")
    title: str = Field(min_length=1, max_length=500)
    acknowledged: Literal[True]


class Withdrawal(Revision):
    reason: str = Field(min_length=1, max_length=2000)


class SearchRequest(Command):
    query: str = Field(min_length=1, max_length=500)
    collection_id: UUID | None = None
    mode: Literal["keyword", "hybrid"] = "keyword"
    limit: int = Field(default=20, ge=1, le=40)


class AnswerRequest(Command):
    query: str = Field(min_length=1, max_length=500)
    collection_id: UUID | None = None
    mode: Literal["keyword", "hybrid"] = "keyword"
    synthesis: Literal["extractive", "generated"] = "extractive"
    acknowledge_provider: bool = False
