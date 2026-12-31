"""1. GET /workspace and 2. POST /workspace."""

from __future__ import annotations

import re
from typing import Literal
from zoneinfo import available_timezones

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from leadscout import db
from leadscout.api.deps import Ctx, ctx, parse_include
from leadscout.services import scheduler
from leadscout.services.web import domain_of
from leadscout.store import estimate_matches, merged_settings, workspace_view

router = APIRouter()

INCLUDES = {"user", "profile", "schedule", "sending", "digest", "usage", "counts", "connections", "lastRun"}
SIZES = {"1–10", "11–50", "51–200", "201–1,000", "1,000+"}
SIGNALS = {"hiring", "funded", "sites", "manual", "competitor", "reviews"}


class ProfileIn(BaseModel):
    website: str | None = Field(default=None, max_length=200)
    offer: str | None = Field(default=None, max_length=500)
    businessType: Literal["b2b", "local", "stores", "partners"] | None = None
    industries: list[str] | None = Field(default=None, max_length=12)
    sizes: list[str] | None = None
    regions: list[str] | None = Field(default=None, max_length=12)
    signals: list[str] | None = None
    exclude: str | None = Field(default=None, max_length=1000)
    status: Literal["draft", "confirmed"] | None = None


class ScheduleIn(BaseModel):
    on: bool | None = None
    every: Literal["day", "weekday", "week"] | None = None
    at: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    tz: str | None = None


class SendingIn(BaseModel):
    daily: int | None = Field(default=None, ge=5, le=100)
    signature: str | None = Field(default=None, max_length=500)


class DigestIn(BaseModel):
    on: bool


class UserIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class WorkspaceIn(BaseModel):
    profile: ProfileIn | None = None
    schedule: ScheduleIn | None = None
    sending: SendingIn | None = None
    digest: DigestIn | None = None
    user: UserIn | None = None
    active: bool | None = None


@router.get("/workspace")
def get_workspace(include: str | None = None, c: Ctx = Depends(ctx)):
    return workspace_view(c.ws, parse_include(include, INCLUDES), c.user)


def _clean_profile(current: dict | None, patch: ProfileIn) -> dict:
    p = {"website": "", "offer": "", "businessType": "b2b", "industries": [], "sizes": [], "regions": [],
         "signals": [], "exclude": "", "pagesRead": [], "status": "draft", **(current or {})}
    p.update(patch.model_dump(exclude_none=True))
    p["sizes"] = [s for s in p["sizes"] if s in SIZES]
    p["signals"] = [s for s in p["signals"] if s in SIGNALS]
    p["industries"] = [i.strip()[:60] for i in p["industries"] if i.strip()]
    p["regions"] = [r.strip()[:60] for r in p["regions"] if r.strip()]
    if p["website"]:
        p["website"] = re.sub(r"^https?://", "", p["website"].strip()).rstrip("/")
    return p


@router.post("/workspace")
def save_workspace(body: WorkspaceIn, dryRun: bool = False, c: Ctx = Depends(ctx)):
    ws = c.ws
    changed: set[str] = set()
    extra: dict = {}

    if body.active is not None and not dryRun:
        changed.add("active")
        if not body.active:
            # Deactivate: stop schedules and sending, drop mailbox tokens, keep the data.
            db.run("delete from app.integrations where workspace_id = %s and provider in ('gmail', 'outlook')", (ws["id"],))
            db.run("update app.leads set send_at = null where workspace_id = %s and status = 'approved' and sent_at is null", (ws["id"],))
    elif not ws["active"] and (body.profile or body.schedule or body.sending or body.digest or body.user):
        raise HTTPException(403, "This workspace is deactivated. Reactivate it first.")

    profile = ws["profile"]
    if body.profile:
        profile = _clean_profile(ws["profile"], body.profile)
        extra["estimate"] = {"matches": estimate_matches(profile)}
        changed.add("profile")
        if dryRun:
            return {**workspace_view(ws, set()), "profile": profile, **extra}

    if dryRun:
        raise HTTPException(400, "dryRun only checks a profile. Send one.")

    s = merged_settings(ws)
    if body.schedule:
        sched = {**s["schedule"], **body.schedule.model_dump(exclude_none=True)}
        if sched["tz"] not in available_timezones() and sched["tz"] != "UTC":
            raise HTTPException(400, f"Unknown time zone {sched['tz']}.")
        s["schedule"] = sched
        changed.add("schedule")
    if body.sending:
        s["sending"] = {**s["sending"], **body.sending.model_dump(exclude_none=True)}
        changed.add("sending")
    if body.digest:
        s["digest"] = body.digest.model_dump()
        changed.add("digest")

    name = ws["name"]
    if profile and profile.get("website") and name == "My workspace":
        name = domain_of(profile["website"]).split(".")[0].capitalize() or name

    ws = db.one(
        """
        update app.workspaces set profile = %(p)s, settings = %(s)s, name = %(name)s,
               owner_name = coalesce(%(owner)s, owner_name), active = coalesce(%(active)s, active), updated_at = now()
        where id = %(id)s returning *
        """,
        {"p": db.j(profile) if profile is not None else None, "s": db.j({k: s[k] for k in ("schedule", "sending", "digest")}),
         "name": name, "owner": body.user.name if body.user else None, "active": body.active, "id": ws["id"]},
    )
    assert ws is not None
    if "schedule" in changed or "active" in changed:
        scheduler.apply(str(ws["id"]), merged_settings(ws)["schedule"], active=ws["active"])
    if body.user:
        changed.add("user")
    return {**workspace_view(ws, changed & INCLUDES, c.user), **extra}
