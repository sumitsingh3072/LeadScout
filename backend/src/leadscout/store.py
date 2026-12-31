"""Reads and writes shared by the API and the worker, and the JSON shapes the UI gets."""

from __future__ import annotations

import copy
from datetime import datetime, time, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo

import psycopg

from leadscout import db
from leadscout.auth import User
from leadscout.config import settings
from leadscout.services import quota

DEFAULT_SETTINGS: dict[str, Any] = {
    "schedule": {"on": False, "every": "weekday", "at": "08:00", "tz": "UTC"},
    "sending": {"daily": 30, "signature": ""},
    "digest": {"on": True},
}
SEND_GAP = timedelta(minutes=12)   # spread approved emails through the day
SEND_DAY_START = time(9, 0)        # sending window, in the workspace's time zone
SEND_DAY_END = time(18, 0)
STEPS = ["Planning searches", "Finding businesses", "Reading their websites", "Scoring fit", "Drafting first emails"]


def merged_settings(ws: dict) -> dict:
    out = copy.deepcopy(DEFAULT_SETTINGS)
    for k, v in (ws.get("settings") or {}).items():
        out[k] = {**out.get(k, {}), **v} if isinstance(v, dict) else v
    return out


# ---------- workspaces ----------

def workspace_for(user: User) -> dict:
    """The user's workspace, created on first use. Keeps email and name in step with sign-in."""
    row = db.one(
        """
        insert into app.workspaces (owner_id, owner_email, owner_name)
        values (%(id)s, %(email)s, %(name)s)
        on conflict (owner_id) do update
          set owner_email = excluded.owner_email,
              owner_name = coalesce(app.workspaces.owner_name, excluded.owner_name)
        returning *
        """,
        {"id": user.id, "email": user.email, "name": user.name},
    )
    assert row is not None
    return row


def get_workspace(workspace_id: str, c: psycopg.Connection | None = None) -> dict | None:
    return db.one("select * from app.workspaces where id = %s", (workspace_id,), c)


def counts(workspace_id: str) -> dict:
    rows = db.all("select status, count(*) n from app.leads where workspace_id = %s group by status", (workspace_id,))
    by = {r["status"]: r["n"] for r in rows}
    week = db.one(
        "select count(*) n from app.leads where workspace_id = %s and sent_at > now() - interval '7 days'", (workspace_id,)
    )
    return {"review": by.get("review", 0), "approved": by.get("approved", 0), "skipped": by.get("skipped", 0), "sentThisWeek": week["n"] if week else 0}


def connections(workspace_id: str) -> dict:
    rows = db.all("select provider, status, label from app.integrations where workspace_id = %s", (workspace_id,))
    out = {p: {"status": "off", "label": None} for p in ("gmail", "outlook", "slack", "sheets", "n8n")}
    for r in rows:
        out[r["provider"]] = {"status": r["status"], "label": r["label"]}
    return out


def mailbox(workspace_id: str) -> dict | None:
    return db.one(
        "select * from app.integrations where workspace_id = %s and provider in ('gmail', 'outlook') and status = 'connected' order by updated_at desc limit 1",
        (workspace_id,),
    )


def usage(workspace_id: str) -> dict:
    month = db.one(
        "select coalesce(sum(processed), 0) n, avg(extract(epoch from finished_at - started_at) / nullif(processed, 0)) s "
        "from app.runs where workspace_id = %s and kind = 'scout' and started_at > date_trunc('month', now())",
        (workspace_id,),
    ) or {}
    per_lead = float(month.get("s") or 5.5)
    used = quota.used_today()
    return {
        "leadsToday": used,
        "dailyCap": settings().daily_ai_cap,
        "resetsAt": quota.resets_at().isoformat(),
        "leadsThisMonth": int(month.get("n") or 0),
        "minutesPer100": round(per_lead * 100 / 60),
    }


def workspace_view(ws: dict, include: set[str], user: User | None = None) -> dict:
    s = merged_settings(ws)
    out: dict[str, Any] = {"id": str(ws["id"]), "name": ws["name"], "active": ws["active"]}
    if "user" in include:
        out["user"] = {"name": ws.get("owner_name") or (user.name if user else None) or "", "email": ws["owner_email"],
                       "avatarUrl": user.avatar_url if user else None}
    if "profile" in include:
        out["profile"] = ws.get("profile")
    if "schedule" in include:
        out["schedule"] = s["schedule"]
    if "sending" in include:
        box = mailbox(str(ws["id"]))
        out["sending"] = {**s["sending"], "from": box["label"] if box else None, "mailbox": box["provider"] if box else None}
    if "digest" in include:
        out["digest"] = s["digest"]
    if "usage" in include:
        out["usage"] = usage(str(ws["id"]))
    if "counts" in include:
        out["counts"] = counts(str(ws["id"]))
    if "connections" in include:
        out["connections"] = connections(str(ws["id"]))
    if "lastRun" in include:
        r = db.one("select * from app.runs where workspace_id = %s and kind = 'scout' order by started_at desc limit 1", (ws["id"],))
        out["lastRun"] = run_summary(r) if r else None
    return out


def estimate_matches(profile: dict) -> int:
    """Rough size of the market for a profile, so the preview reacts to edits. Same formula as the UI demo."""
    base = {"b2b": 160, "local": 240, "stores": 190, "partners": 120}.get(profile.get("businessType", "b2b"), 160)
    f = (0.55 + len(profile.get("industries", [])) * 0.12 + len(profile.get("sizes", [])) * 0.1
         + len(profile.get("regions", [])) * 0.18 - len(profile.get("signals", [])) * 0.05)
    return max(20, round(base * f / 5) * 5)


# ---------- runs ----------

class RunConflict(Exception):
    pass


def create_run(workspace_id: str, kind: str, *, trigger: str = "manual", limit: int | None = None,
               website: str | None = None, c: psycopg.Connection | None = None) -> dict:
    try:
        row = db.one(
            """
            insert into app.runs (workspace_id, kind, trigger, lead_limit, website, number)
            values (%(w)s, %(k)s, %(t)s, %(l)s, %(site)s,
                    (select coalesce(max(number), 0) + 1 from app.runs where workspace_id = %(w)s and kind = %(k)s))
            returning *
            """,
            {"w": workspace_id, "k": kind, "t": trigger, "l": limit, "site": website},
            c,
        )
    except psycopg.errors.UniqueViolation as e:
        raise RunConflict from e
    assert row is not None
    return row


def event(run_id: str, text: str, c: psycopg.Connection | None = None) -> None:
    db.run("insert into app.run_events (run_id, text) values (%s, %s)", (run_id, text), c)


def progress(r: dict) -> float:
    if r["status"] in ("done", "capped"):
        return 1.0
    found, processed = r["found"] or 0, r["processed"] or 0
    return {"queued": 0.0, "planning": 0.05, "finding": 0.15, "reading": 0.3, "drafting": 0.7}.get(
        r["phase"], 0.15 + 0.85 * (processed / found if found else 0)
    )


def steps(r: dict) -> list[dict]:
    if r["kind"] == "profile":
        labels, at = ["Reading your website", "Drafting your ideal customer"], {"queued": 0, "reading": 0, "drafting": 1}.get(r["phase"], 2)
    else:
        labels = STEPS
        if r["status"] in ("done", "capped"):
            at = len(STEPS)
        elif r["phase"] == "researching":
            share = (r["processed"] / r["found"]) if r["found"] else 0
            at = 2 if share < 0.4 else 3 if share < 0.9 else 4
        else:
            at = {"queued": 0, "planning": 0, "finding": 1}.get(r["phase"], 0)
    if r["status"] in ("done", "capped"):
        at = len(labels)
    return [{"label": l, "state": "done" if i < at else "active" if i == at and r["status"] in ("queued", "running") else "waiting"} for i, l in enumerate(labels)]


def iso(v: datetime | None) -> str | None:
    return v.isoformat() if v else None


def run_summary(r: dict) -> dict:
    return {
        "id": str(r["id"]), "number": r["number"], "kind": r["kind"], "status": r["status"], "trigger": r["trigger"],
        "startedAt": iso(r["started_at"]), "finishedAt": iso(r["finished_at"]), "scanned": r["processed"], "strong": r["strong"],
    }


# ---------- leads ----------

def lead_row(r: dict) -> dict:
    return {
        "id": str(r["id"]), "company": r["company"], "site": r["site"], "why": r["why"] or "", "segment": r["segment"] or "",
        "city": r["city"], "industry": r["industry"], "fit": r["fit"] or 0, "status": r["status"],
    }


def lead_detail(r: dict, include: set[str]) -> dict:
    out: dict[str, Any] = {"lead": {**lead_row(r), "industry": r["industry"], "size": r["size"], "founded": r["founded"],
                                    "email": r["email"], "sendAt": iso(r["send_at"]), "sentAt": iso(r["sent_at"])}}
    if "signals" in include:
        out["signals"] = r["signals"] or []
    if "draft" in include:
        out["draft"] = {"subject": r["subject"], "body": r["body"]} if r["subject"] or r["body"] else None
    if "company" in include:
        out["company"] = r["facts"] or []
    return out


def next_send_slot(ws: dict, c: psycopg.Connection) -> datetime:
    """The next free time to send, keeping a gap between emails and the daily limit, from 09:00
    in the workspace's time zone."""
    s = merged_settings(ws)
    tz = ZoneInfo(s["schedule"].get("tz") or "UTC")
    daily = int(s["sending"].get("daily", 30))
    last = c.execute(
        "select max(send_at) t from app.leads where workspace_id = %s and send_at is not null and (sent_at is null or sent_at > now() - interval '1 day')",
        (ws["id"],),
    ).fetchone()
    now = datetime.now(timezone.utc)
    slot = max(now, (last["t"] + SEND_GAP) if last and last["t"] else now)
    for _ in range(14):
        local = slot.astimezone(tz)
        start = datetime.combine(local.date(), SEND_DAY_START, tz)
        if local >= datetime.combine(local.date(), SEND_DAY_END, tz):
            slot = (start + timedelta(days=1)).astimezone(timezone.utc)
            continue
        if local < start:
            slot = start.astimezone(timezone.utc)
        day_end = start + timedelta(days=1)
        n = c.execute(
            "select count(*) n from app.leads where workspace_id = %s and send_at >= %s and send_at < %s",
            (ws["id"], start, day_end),
        ).fetchone()["n"]
        if n < daily:
            return slot
        slot = (start + timedelta(days=1)).astimezone(timezone.utc)
    return slot
