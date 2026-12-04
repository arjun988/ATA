"""Explicit tasks follow whole-matter ACLs; assignment never grants matter access."""
import json
from datetime import date, datetime, timezone
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import and_, func, or_, select
from sqlalchemy.dialects.postgresql import insert

from app.api.deps import CurrentUser, DbSession
from app.models.diary import MatterDiaryEntry, MatterDiaryReview
from app.models.matter import CaseShare
from app.models.task import MatterTask
from app.models.user import User
from app.services.audit import write_audit
from app.services.case_access import grant_from_case, require_case_access
from app.services.crypto_at_rest import decrypt_text, encrypt_bytes
from app.services.diary_reviews import decode, encode

router = APIRouter(prefix="/cases/{case_id}/tasks", tags=["matter tasks"])
TaskStatus = Literal["open", "in_progress", "done", "cancelled"]
TaskPriority = Literal["low", "normal", "high"]


class TaskContent(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=6000)
    status: TaskStatus = "open"
    priority: TaskPriority = "normal"
    assignee_id: UUID | None = None
    due_date: date | None = None

    @field_validator("title", "description", mode="before")
    @classmethod
    def strip_text(cls, value):
        return value.strip() if isinstance(value, str) else value


class TaskCreate(TaskContent):
    task_id: UUID = Field(default_factory=uuid4)
    source_review_id: UUID | None = None
    source_item_id: str | None = Field(default=None, pattern=r"^follow_ups-[0-7]$")

    @model_validator(mode="after")
    def paired_source(self):
        if (self.source_review_id is None) != (self.source_item_id is None):
            raise ValueError("Provide both source review and follow-up item, or neither.")
        return self


class TaskUpdate(TaskContent):
    version: int = Field(ge=1)


async def access(db, user, case_id, *, write=False):
    case = await require_case_access(db, user.id, case_id, min_role="editor" if write else "viewer")
    grant = grant_from_case(case)
    if not grant or grant.folder_id:
        raise HTTPException(403, "Tasks require access to the whole matter, not only a document folder.")
    return case


def candidates(user, case):
    return select(User).outerjoin(CaseShare, and_(CaseShare.grantee_user_id == User.id, CaseShare.case_id == case.id)).where(
        User.organization_id == user.organization_id, User.is_active.is_(True), User.email_verified_at.is_not(None),
        User.deleted_at.is_(None), or_(User.id == case.user_id,
            and_(CaseShare.folder_id.is_(None), CaseShare.role.in_(("owner", "editor")))))


async def eligible(db, user, case, assignee_id):
    if assignee_id and not await db.scalar(candidates(user, case).where(User.id == assignee_id)):
        raise HTTPException(422, "Choose an active, verified member with whole-matter edit access, or leave this task unassigned.")


def encrypted(value):
    return encrypt_bytes(value.encode("utf-8")).decode("utf-8")


def content(row):
    return {"title": decrypt_text(row.title), "description": decrypt_text(row.description), "status": row.status,
        "priority": row.priority, "assignee_id": row.assignee_id, "due_date": row.due_date}


async def output(db, user, case, rows):
    members = (await db.scalars(candidates(user, case))).unique().all()
    active_ids = {member.id for member in members}
    ids = {value for row in rows for value in (row.assignee_id, row.created_by_id, row.updated_by_id, row.completed_by_id) if value}
    names = dict((await db.execute(select(User.id, User.full_name).where(User.id.in_(ids),
        User.organization_id == user.organization_id, User.deleted_at.is_(None)))).all()) if ids else {}
    sources = {row.id: json.loads(decrypt_text(row.source_snapshot)) for row in rows if row.source_snapshot}
    source_ids = [UUID(source["entry_id"]) for source in sources.values()]
    versions = dict((await db.execute(select(MatterDiaryEntry.id, MatterDiaryEntry.version).where(
        MatterDiaryEntry.id.in_(source_ids), MatterDiaryEntry.case_id == case.id,
        MatterDiaryEntry.organization_id == user.organization_id))).all()) if source_ids else {}
    for source in sources.values():
        source["is_current_version"] = versions.get(UUID(source["entry_id"])) == source["published_version"]
    return [{**content(row), "id": row.id, "case_id": row.case_id, "version": row.version,
        "assignee_name": names.get(row.assignee_id), "assignee_available": row.assignee_id in active_ids if row.assignee_id else True,
        "created_by_name": names.get(row.created_by_id), "updated_by_name": names.get(row.updated_by_id),
        "completed_by_name": names.get(row.completed_by_id), "completed_at": row.completed_at,
        "created_at": row.created_at, "updated_at": row.updated_at,
        "source": sources.get(row.id)} for row in rows]


async def audit(db, user, row, action):
    await write_audit(db, user_id=user.id, action=action, resource_type="matter_task", resource_id=str(row.id),
        meta={"case_id": str(row.case_id), "organization_id": str(row.organization_id), "version": row.version,
            "status": row.status, "assignee_id": str(row.assignee_id) if row.assignee_id else None})


def source_item(review, payload, item, current_version):
    return {"review_id": str(review.id), "item_id": item["id"], "entry_id": str(review.entry_id),
        "entry_title": payload["source"]["title"], "source_version": review.source_version,
        "published_version": review.published_version, "approved_at": review.approved_at.isoformat(),
        "text": item["text"], "owner_hint": item["owner"], "deadline_hint": item["deadline"],
        "is_current_version": current_version == review.published_version}


@router.get("")
async def list_tasks(case_id: UUID, user: CurrentUser, db: DbSession,
    status: Literal["active", "all", "open", "in_progress", "done", "cancelled"] = "active",
    mine: bool = False, offset: int = Query(0, ge=0), limit: int = Query(30, ge=1, le=100)):
    case = await access(db, user, case_id)
    scope = (MatterTask.case_id == case_id, MatterTask.organization_id == user.organization_id)
    filters = list(scope)
    if status == "active": filters.append(MatterTask.status.in_(("open", "in_progress")))
    elif status != "all": filters.append(MatterTask.status == status)
    if mine: filters.append(MatterTask.assignee_id == user.id)
    total = await db.scalar(select(func.count()).select_from(MatterTask).where(*filters))
    counts = dict((await db.execute(select(MatterTask.status, func.count()).where(*scope).group_by(MatterTask.status))).all())
    rows = (await db.scalars(select(MatterTask).where(*filters).order_by(MatterTask.due_date.asc().nulls_last(),
        MatterTask.created_at.desc(), MatterTask.id.desc()).offset(offset).limit(limit))).all()
    return {"items": await output(db, user, case, rows), "total": total, "counts": counts,
        "can_write": grant_from_case(case).role in ("owner", "editor")}


@router.get("/assignees")
async def assignees(case_id: UUID, user: CurrentUser, db: DbSession):
    case = await access(db, user, case_id, write=True)
    rows = (await db.scalars(candidates(user, case).order_by(User.full_name, User.id))).unique().all()
    return [{"id": member.id, "name": member.full_name, "email": member.email} for member in rows]


@router.get("/follow-ups")
async def follow_ups(case_id: UUID, user: CurrentUser, db: DbSession,
    offset: int = Query(0, ge=0), limit: int = Query(10, ge=1, le=30)):
    await access(db, user, case_id, write=True)
    scope = (MatterDiaryReview.case_id == case_id, MatterDiaryReview.organization_id == user.organization_id,
        MatterDiaryReview.status == "approved")
    total = await db.scalar(select(func.count()).select_from(MatterDiaryReview).where(*scope))
    rows = (await db.execute(select(MatterDiaryReview, MatterDiaryEntry.version)
        .join(MatterDiaryEntry, MatterDiaryEntry.id == MatterDiaryReview.entry_id).where(*scope)
        .order_by(MatterDiaryReview.approved_at.desc(), MatterDiaryReview.id.desc()).offset(offset).limit(limit))).all()
    existing = {(review_id, item_id): task_id for review_id, item_id, task_id in (await db.execute(
        select(MatterTask.source_review_id, MatterTask.source_item_id, MatterTask.id).where(
            MatterTask.case_id == case_id, MatterTask.organization_id == user.organization_id,
            MatterTask.source_review_id.in_([row.id for row, _ in rows])))).all()}
    items = []
    for review, current_version in rows:
        payload = decode(review)
        for item in payload["items"]:
            if item["included"] and item["id"].startswith("follow_ups-"):
                items.append({**source_item(review, payload, item, current_version), "task_id": existing.get((review.id, item["id"]))})
    return {"items": items, "review_total": total}


@router.get("/{task_id}")
async def get_task(case_id: UUID, task_id: UUID, user: CurrentUser, db: DbSession):
    case = await access(db, user, case_id)
    row = await db.scalar(select(MatterTask).where(MatterTask.id == task_id,
        MatterTask.case_id == case_id, MatterTask.organization_id == user.organization_id))
    if not row: raise HTTPException(404, "Task not found")
    await audit(db, user, row, "task.read")
    return (await output(db, user, case, [row]))[0]


@router.post("", status_code=201)
async def create_task(case_id: UUID, body: TaskCreate, user: CurrentUser, db: DbSession):
    case = await access(db, user, case_id, write=True)
    await eligible(db, user, case, body.assignee_id)
    snapshot = None
    if body.source_review_id:
        result = (await db.execute(select(MatterDiaryReview, MatterDiaryEntry.version)
            .join(MatterDiaryEntry, MatterDiaryEntry.id == MatterDiaryReview.entry_id).where(
                MatterDiaryReview.id == body.source_review_id, MatterDiaryReview.case_id == case_id,
                MatterDiaryReview.organization_id == user.organization_id, MatterDiaryReview.status == "approved"))).first()
        if not result: raise HTTPException(404, "Approved follow-up not found")
        review, current_version = result
        payload = decode(review)
        item = next((item for item in payload["items"] if item["id"] == body.source_item_id and item["included"]), None)
        if not item: raise HTTPException(404, "Approved follow-up not found")
        snapshot = encode(source_item(review, payload, item, current_version))
    done = body.status == "done"
    row = (await db.execute(insert(MatterTask).values(id=body.task_id, organization_id=user.organization_id,
        case_id=case_id, title=encrypted(body.title), description=encrypted(body.description), status=body.status,
        priority=body.priority, assignee_id=body.assignee_id, due_date=body.due_date, created_by_id=user.id,
        updated_by_id=user.id, completed_at=datetime.now(timezone.utc) if done else None,
        completed_by_id=user.id if done else None, source_review_id=body.source_review_id,
        source_item_id=body.source_item_id, source_snapshot=snapshot, version=1)
        .on_conflict_do_nothing().returning(MatterTask))).scalar_one_or_none()
    if not row:
        row = await db.scalar(select(MatterTask).where(MatterTask.id == body.task_id,
            MatterTask.organization_id == user.organization_id, MatterTask.case_id == case_id))
        if not row:
            raise HTTPException(409, "A task already exists for this approved follow-up, or the task ID is unavailable. Refresh follow-ups and open the existing task.")
        expected = body.model_dump(include=set(TaskContent.model_fields))
        if row.created_by_id != user.id or content(row) != expected or row.source_review_id != body.source_review_id or row.source_item_id != body.source_item_id:
            raise HTTPException(409, "This task was already created with different content. Reopen the saved task before editing.")
    else:
        await audit(db, user, row, "task.created")
    return (await output(db, user, case, [row]))[0]


@router.patch("/{task_id}")
async def update_task(case_id: UUID, task_id: UUID, body: TaskUpdate, user: CurrentUser, db: DbSession):
    case = await access(db, user, case_id, write=True)
    row = await db.scalar(select(MatterTask).where(MatterTask.id == task_id,
        MatterTask.case_id == case_id, MatterTask.organization_id == user.organization_id).with_for_update())
    if not row: raise HTTPException(404, "Task not found")
    expected = body.model_dump(include=set(TaskContent.model_fields))
    if content(row) == expected:
        return (await output(db, user, case, [row]))[0]
    if row.version != body.version:
        raise HTTPException(409, "This task changed in another tab. Your edits have been kept. Reload the saved task before editing again.")
    if row.assignee_id != body.assignee_id:
        await eligible(db, user, case, body.assignee_id)
    previous_status = row.status
    row.title = encrypted(body.title); row.description = encrypted(body.description)
    row.status = body.status; row.priority = body.priority; row.assignee_id = body.assignee_id; row.due_date = body.due_date
    row.updated_by_id = user.id; row.version += 1
    if previous_status != body.status:
        row.completed_at = datetime.now(timezone.utc) if body.status == "done" else None
        row.completed_by_id = user.id if body.status == "done" else None
    await db.flush(); await db.refresh(row)
    action = "task.completed" if body.status == "done" and previous_status != "done" else "task.updated"
    await audit(db, user, row, action)
    return (await output(db, user, case, [row]))[0]
