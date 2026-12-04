"""Review contracts and deterministic publication text. No AI or external actions."""
import json
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import update, func

from app.models.diary import MatterDiaryReview
from app.services.crypto_at_rest import decrypt_text, encrypt_bytes

SECTIONS = [("summary", "Summary"), ("facts", "Reported facts"), ("issues", "Issues raised"),
    ("decisions", "Decisions"), ("follow_ups", "Follow-ups"), ("open_questions", "Questions to clarify")]


class ReviewItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1, max_length=40)
    text: str = Field(max_length=1500)
    included: bool
    owner: str = Field(default="", max_length=200)
    deadline: str = Field(default="", max_length=200)


class ReviewWrite(BaseModel):
    version: int = Field(ge=1)
    items: list[ReviewItem] = Field(min_length=1, max_length=39)


class ReviewAction(BaseModel):
    version: int = Field(ge=1)


class ReviewApproval(ReviewAction):
    acknowledged: Literal[True]


def initial_items(suggestions):
    result = []
    for section, _ in SECTIONS:
        values = [suggestions[section]] if section == "summary" else suggestions[section]
        for i, value in enumerate(values):
            item = ReviewItem(id=f"{section}-{i}", text=value if isinstance(value, str) else value["text"], included=True)
            if section == "follow_ups":
                item.owner = value["owner_hint"] or ""
                item.deadline = value["deadline_hint"] or ""
            result.append(item.model_dump())
    return result


def decode(row):
    return json.loads(decrypt_text(row.payload))


def encode(value):
    return encrypt_bytes(json.dumps(value, ensure_ascii=False).encode("utf-8")).decode("utf-8")


def validate_items(items, payload):
    original = initial_items(payload["suggestions"])
    by_id = {item.id: item.model_dump() for item in items}
    if len(by_id) != len(items) or set(by_id) != {item["id"] for item in original}:
        raise ValueError("The review item list changed. Reopen the saved review.")
    ordered = [by_id[item["id"]] for item in original]
    for item in ordered:
        if item["id"].startswith("open_questions-") and len(item["text"]) > 500:
            raise ValueError("Clarification questions must be at most 500 characters.")
        if not item["id"].startswith("follow_ups-") and (item["owner"] or item["deadline"]):
            raise ValueError("Only follow-ups can have owner or timing hints.")
    return ordered


def render_selection(items, source_version):
    parts = [f"Reviewed debrief · based on entry version {source_version}"]
    selected = [item for item in items if item["included"]]
    if not selected or any(not item["text"].strip() for item in selected):
        raise ValueError("Include at least one suggestion and fill in all selected wording before approving.")
    for section, label in SECTIONS:
        rows = [item for item in selected if item["id"].rsplit("-", 1)[0] == section]
        if not rows:
            continue
        lines = []
        for item in rows:
            line = "• " + item["text"].strip()
            if section == "follow_ups":
                line += f"\n  Owner mentioned: {item['owner'].strip() or 'Not stated'}\n  Timing mentioned: {item['deadline'].strip() or 'Not stated'}"
            lines.append(line)
        parts.append(label + "\n" + "\n".join(lines))
    return "\n\n".join(parts)


async def stale_reviews(db, entry_id):
    # Called with the diary entry locked, before its version update is committed.
    await db.execute(update(MatterDiaryReview).where(MatterDiaryReview.entry_id == entry_id,
        MatterDiaryReview.status == "pending").values(status="stale",
        version=MatterDiaryReview.version + 1, updated_at=func.now()))
