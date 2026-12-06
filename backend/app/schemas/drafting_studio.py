"""Manual drafting contracts; no executable templates or automatic provider calls."""
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class StrictBody(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class TemplateContent(StrictBody):
    name: str = Field(min_length=1, max_length=200)
    category: str = Field(default="general", min_length=1, max_length=80)
    body_markdown: str = Field(min_length=1, max_length=100000)
    style_notes: str = Field(default="", max_length=6000)


class TemplateCreate(StrictBody):
    id: UUID
    content: TemplateContent


class TemplateSave(StrictBody):
    request_id: UUID
    version: int = Field(ge=1)
    content: TemplateContent


class TemplatePublish(StrictBody):
    version: int = Field(ge=1)
    revision: int = Field(ge=1)
    acknowledge_organization_sharing: bool


class TemplateArchive(StrictBody):
    version: int = Field(ge=1)
    archived: bool


class DraftContent(StrictBody):
    title: str = Field(min_length=1, max_length=200)
    body_markdown: str = Field(default="", max_length=150000)
    instructions: str = Field(default="", max_length=10000)
    language: str = Field(default="en", min_length=2, max_length=16, pattern=r"^[a-zA-Z-]+$")


class DraftCreate(StrictBody):
    id: UUID
    content: DraftContent
    template_id: UUID | None = None
    template_revision: int | None = Field(default=None, ge=1)

    @model_validator(mode="after")
    def template_pair(self):
        if (self.template_id is None) != (self.template_revision is None):
            raise ValueError("Select both a template and its reviewed published revision")
        if self.template_id and self.content.body_markdown:
            raise ValueError("Start from template text or a manual body, not both")
        return self


class DraftSave(StrictBody):
    request_id: UUID
    version: int = Field(ge=1)
    content: DraftContent
    archived: bool = False
