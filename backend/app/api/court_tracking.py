"""Manual court tracking. No scraping, automatic sync, or deadline calculation."""
import hashlib
import json
import re
from datetime import date, datetime, timedelta, timezone
from typing import Literal
from urllib.parse import urlsplit
from uuid import UUID
from fastapi import APIRouter, HTTPException, Query
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from app.api.deps import CurrentUser, DbSession
from app.models.court_tracking import CourtTracking as Profile, CourtObservation as Observation
from app.services.audit import write_audit
from app.services.case_access import require_case_access, grant_from_case
from app.services.crypto_at_rest import decrypt_text
from app.services.diary_reviews import encode

router = APIRouter(prefix="/cases/{case_id}/court-tracking", tags=["court tracking"])
Kind = Literal["hearing", "cause_list", "order", "status"]


def safe_url(value):
    if not value:
        return ""
    try:
        parsed = urlsplit(value)
        if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password or any(ord(c) < 33 for c in value) or "\\" in value:
            raise ValueError()
        parsed.port
    except ValueError:
        raise ValueError("Use a complete HTTPS source URL without credentials or spaces.") from None
    return value


class ProfileContent(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    court_name: str = Field(min_length=1, max_length=250)
    court_level: Literal["district", "high", "supreme", "tribunal", "other"]
    case_number: str = Field(max_length=150)
    cnr: str = Field(max_length=16)
    portal_url: str = Field(max_length=2000)
    notes: str = Field(max_length=3000)

    @field_validator("cnr")
    @classmethod
    def cnr_format(cls, value):
        value = value.upper()
        if value and not re.fullmatch(r"[A-Z0-9]{16}", value):
            raise ValueError("CNR must contain 16 letters/digits without spaces or hyphens.")
        return value

    @field_validator("portal_url")
    @classmethod
    def portal(cls, value):
        return safe_url(value)

    @model_validator(mode="after")
    def identifier(self):
        if not self.cnr and not self.case_number:
            raise ValueError("Enter a CNR or a court case number.")
        return self


class ProfileWrite(ProfileContent):
    version: int = Field(ge=0)


class ObservationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    observation_id: UUID
    profile_version: int = Field(ge=1)
    kind: Kind
    title: str = Field(min_length=1, max_length=250)
    notes: str = Field(max_length=10000)
    event_date: date | None
    hearing_date_unavailable: bool = False
    source_type: Literal["official_portal", "court_document", "other"]
    source_url: str = Field(max_length=2000)
    source_reference: str = Field(min_length=1, max_length=500)
    checked_at: AwareDatetime
    acknowledged: Literal[True]

    @field_validator("source_url")
    @classmethod
    def url(cls, value):
        return safe_url(value)

    @field_validator("checked_at")
    @classmethod
    def checked(cls, value):
        if value > datetime.now(timezone.utc) + timedelta(minutes=5):
            raise ValueError("The source-check time cannot be in the future.")
        return value.astimezone(timezone.utc)

    @model_validator(mode="after")
    def required_details(self):
        if self.source_type == "official_portal" and not self.source_url:
            raise ValueError("Record the portal URL that you checked.")
        if self.kind in ("order", "cause_list") and not self.event_date:
            raise ValueError("Enter the order or cause-list date.")
        if self.kind == "hearing" and not self.event_date and not self.hearing_date_unavailable:
            raise ValueError("Enter the hearing date or explicitly confirm that the source gives no next date.")
        if self.event_date and self.hearing_date_unavailable:
            raise ValueError("Choose either a date or no announced date, not both.")
        return self


class Withdrawal(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    version: int = Field(ge=1)
    reason: str = Field(min_length=1, max_length=2000)


def decode(value):
    return json.loads(decrypt_text(value))


async def access(db, user, case_id, write=False):
    case = await require_case_access(db, user.id, case_id, min_role="editor" if write else "viewer")
    grant = grant_from_case(case)
    if not grant or grant.folder_id:
        raise HTTPException(403, "Court tracking requires access to the whole matter.")


async def audit(db, user, case_id, action, record_id=None, version=None):
    await write_audit(db, user_id=user.id, action=action, resource_type="court_tracking",
        resource_id=str(record_id or case_id), meta={"case_id": str(case_id), "organization_id": str(user.organization_id), "version": version})


def profile_output(row):
    return {"version": row.version, "updated_at": row.updated_at, **decode(row.payload)} if row else None


def observation_output(row, profile_version, full=False):
    value = decode(row.payload)
    result = {"id": row.id, "kind": row.kind, "status": row.status, "version": row.version,
        "title": value["title"], "event_date": row.event_date, "checked_at": row.checked_at,
        "created_at": row.created_at, "recorded_by_name": value["actor_name"], "profile_version": row.profile_version,
        "historical_profile": row.profile_version != profile_version, "recorded_by_id": value["actor_id"]}
    if full:
        result.update({"snapshot": value, "withdrawal": decode(row.withdrawal_snapshot) if row.withdrawal_snapshot else None})
    return result


async def profile_for(db, user, case_id, lock=False):
    query = select(Profile).where(Profile.case_id == case_id, Profile.organization_id == user.organization_id)
    if lock:
        query = query.with_for_update().execution_options(populate_existing=True)
    return await db.scalar(query)


@router.get("")
async def get_tracker(case_id: UUID, user: CurrentUser, db: DbSession):
    await access(db, user, case_id)
    profile = await profile_for(db, user, case_id)
    hearing = None
    latest = None
    if profile:
        filters = (Observation.organization_id == user.organization_id, Observation.case_id == case_id,
            Observation.profile_version == profile.version, Observation.status == "active")
        row = await db.scalar(select(Observation).where(*filters, Observation.kind == "hearing")
            .order_by(Observation.checked_at.desc(), Observation.created_at.desc(), Observation.id.desc()).limit(1))
        hearing = observation_output(row, profile.version, full=True) if row else None
        latest = await db.scalar(select(func.max(Observation.checked_at)).where(*filters))
    await audit(db, user, case_id, "court.tracker_read")
    return {"profile": profile_output(profile), "latest_hearing": hearing, "latest_checked_at": latest,
        "mode": "manual", "automatic_sync": False}


@router.put("/profile")
async def save_profile(case_id: UUID, body: ProfileWrite, user: CurrentUser, db: DbSession):
    await access(db, user, case_id, write=True)
    value = body.model_dump(include=set(ProfileContent.model_fields))
    row = await profile_for(db, user, case_id, lock=True)
    if not row:
        if body.version != 0:
            raise HTTPException(409, "Court profile changed. Reopen the tracker.")
        row = (await db.execute(insert(Profile).values(case_id=case_id, organization_id=user.organization_id,
            version=1, payload=encode(value)).on_conflict_do_nothing(index_elements=[Profile.case_id]).returning(Profile))).scalar_one_or_none()
        if not row:
            row = await profile_for(db, user, case_id, lock=True)
            if not row or decode(row.payload) != value:
                raise HTTPException(409, "Court profile changed. Reopen the tracker.")
    elif decode(row.payload) == value:
        return profile_output(row)
    else:
        if row.version != body.version:
            raise HTTPException(409, "Court profile changed. Your edits are kept; reopen the tracker before saving.")
        row.payload = encode(value); row.version += 1
    await db.flush(); await db.refresh(row)
    await audit(db, user, case_id, "court.profile_saved", version=row.version)
    return profile_output(row)


@router.get("/observations")
async def observations(case_id: UUID, user: CurrentUser, db: DbSession, kind: Kind | None = None,
    offset: int = Query(0, ge=0), limit: int = Query(20, ge=1, le=50)):
    await access(db, user, case_id)
    profile = await profile_for(db, user, case_id)
    filters = [Observation.case_id == case_id, Observation.organization_id == user.organization_id]
    if kind:
        filters.append(Observation.kind == kind)
    total = await db.scalar(select(func.count()).select_from(Observation).where(*filters))
    rows = (await db.scalars(select(Observation).where(*filters).order_by(Observation.checked_at.desc(),
        Observation.created_at.desc(), Observation.id.desc()).offset(offset).limit(limit))).all()
    await audit(db, user, case_id, "court.observations_read")
    return {"items": [observation_output(row, profile.version if profile else 0) for row in rows], "total": total}


@router.get("/observations/{observation_id}")
async def get_observation(case_id: UUID, observation_id: UUID, user: CurrentUser, db: DbSession):
    await access(db, user, case_id)
    row = await db.scalar(select(Observation).where(Observation.id == observation_id,
        Observation.case_id == case_id, Observation.organization_id == user.organization_id))
    if not row:
        raise HTTPException(404, "Court observation not found")
    profile = await profile_for(db, user, case_id)
    await audit(db, user, case_id, "court.observation_read", row.id, row.version)
    return observation_output(row, profile.version if profile else 0, full=True)


@router.post("/observations", status_code=201)
async def record(case_id: UUID, body: ObservationCreate, user: CurrentUser, db: DbSession):
    await access(db, user, case_id, write=True)
    # Serialize creation with profile changes; observations preserve the exact profile used.
    profile = await profile_for(db, user, case_id, lock=True)
    fingerprint = hashlib.sha256(json.dumps(body.model_dump(mode="json"), sort_keys=True).encode()).hexdigest()
    async def retry(row):
        if not row or row.user_id != user.id or row.creation_fingerprint != fingerprint:
            raise HTTPException(409, "This observation ID is already used. Refresh history before starting again.")
        return observation_output(row, profile.version if profile else 0, full=True)
    existing = await db.scalar(select(Observation).where(Observation.id == body.observation_id,
        Observation.case_id == case_id, Observation.organization_id == user.organization_id))
    if existing:
        return await retry(existing)
    if not profile or profile.version != body.profile_version:
        raise HTTPException(409, "Court profile changed. Review the saved case details before recording this observation.")
    value = body.model_dump(mode="json", exclude={"observation_id", "acknowledged"})
    value.update({"profile": decode(profile.payload), "actor_id": str(user.id), "actor_name": user.full_name})
    row = (await db.execute(insert(Observation).values(id=body.observation_id, case_id=case_id,
        organization_id=user.organization_id, user_id=user.id, profile_version=profile.version, version=1,
        status="active", kind=body.kind, event_date=body.event_date, checked_at=body.checked_at,
        payload=encode(value), creation_fingerprint=fingerprint).on_conflict_do_nothing(index_elements=[Observation.id])
        .returning(Observation))).scalar_one_or_none()
    if not row:
        existing = await db.scalar(select(Observation).where(Observation.id == body.observation_id,
            Observation.case_id == case_id, Observation.organization_id == user.organization_id))
        return await retry(existing)
    await audit(db, user, case_id, "court.observation_recorded", row.id, row.version)
    return observation_output(row, profile.version, full=True)


@router.post("/observations/{observation_id}/withdraw")
async def withdraw(case_id: UUID, observation_id: UUID, body: Withdrawal, user: CurrentUser, db: DbSession):
    await access(db, user, case_id, write=True)
    row = await db.scalar(select(Observation).where(Observation.id == observation_id,
        Observation.case_id == case_id, Observation.organization_id == user.organization_id).with_for_update())
    if not row:
        raise HTTPException(404, "Court observation not found")
    if row.status == "withdrawn":
        old = decode(row.withdrawal_snapshot)
        if old["version"] != body.version or old["reason"] != body.reason or old["actor_id"] != str(user.id):
            raise HTTPException(409, "This observation was already withdrawn. Refresh history.")
    else:
        if row.version != body.version:
            raise HTTPException(409, "This observation changed. Refresh history before withdrawing it.")
        row.status = "withdrawn"; row.version += 1
        row.withdrawal_snapshot = encode({"reason": body.reason, "actor_id": str(user.id), "actor_name": user.full_name,
            "at": datetime.now(timezone.utc).isoformat(), "version": body.version})
        await audit(db, user, case_id, "court.observation_withdrawn", row.id, row.version)
    profile = await profile_for(db, user, case_id)
    return observation_output(row, profile.version if profile else 0, full=True)
