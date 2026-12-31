"""3. POST /runs and 4. GET /runs[/{id}]."""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from leadscout import db
from leadscout.api.deps import Ctx, active_ctx, ctx, parse_include
from leadscout.services import jobs, quota
from leadscout.store import RunConflict, create_run, iso, lead_row, progress, run_summary, steps

router = APIRouter()

MIN_LEADS, MAX_LEADS = 25, 100


class RunIn(BaseModel):
    kind: Literal["scout", "profile"]
    limit: int | None = Field(default=None, ge=MIN_LEADS, le=MAX_LEADS)
    website: str | None = Field(default=None, max_length=200)


@router.post("/runs", status_code=202)
def start_run(body: RunIn, c: Ctx = Depends(active_ctx)):
    profile = c.ws["profile"] or {}
    if body.kind == "scout":
        if not profile.get("offer"):
            raise HTTPException(400, "Set up your ideal customer first.")
        left = quota.left_today()
        if left < 1:
            return JSONResponse({"detail": "Today's free AI quota is used up.", "retryAt": quota.resets_at().isoformat()}, status_code=429)
        limit = min(body.limit or 50, left)
        job_kind, website = "plan", None
    else:
        website = (body.website or profile.get("website") or "").strip()
        if not website:
            raise HTTPException(400, "Add your company website first.")
        if quota.left_today() < 1:
            return JSONResponse({"detail": "Today's free AI quota is used up.", "retryAt": quota.resets_at().isoformat()}, status_code=429)
        limit, job_kind = None, "profile"
    try:
        run = create_run(c.wid, body.kind, limit=limit, website=website)
    except RunConflict:
        raise HTTPException(409, f"A {body.kind} run is already going.") from None
    jobs.send({"kind": job_kind, "runId": str(run["id"])})
    return {"id": str(run["id"]), "number": run["number"], "status": run["status"]}


@router.get("/runs")
def list_runs(kind: Literal["scout", "profile"] = "scout", limit: int = 12, cursor: str | None = None, c: Ctx = Depends(ctx)):
    limit = max(1, min(limit, 50))
    offset = int(cursor) if cursor and cursor.isdigit() else 0
    rows = db.all(
        "select * from app.runs where workspace_id = %s and kind = %s order by started_at desc limit %s offset %s",
        (c.wid, kind, limit + 1, offset),
    )
    nxt = str(offset + limit) if len(rows) > limit else None
    return {"items": [run_summary(r) for r in rows[:limit]], "next": nxt}


@router.get("/runs/{run_id}")
def get_run(run_id: UUID, include: str | None = None, since: int = 0, leadsLimit: int = 5, c: Ctx = Depends(ctx)):
    inc = parse_include(include, {"steps", "events", "leads", "profile"})
    r = db.one("select * from app.runs where id = %s and workspace_id = %s", (run_id, c.wid))
    if r is None:
        raise HTTPException(404, "Run not found.")
    out = {
        **run_summary(r),
        "phase": r["phase"],
        "progress": round(progress(r), 3),
        "counters": {"found": r["found"], "processed": r["processed"], "strong": r["strong"], "drafted": r["drafted"]},
        "segments": r["segments"],
        "error": r["error"],
    }
    if "steps" in inc:
        out["steps"] = steps(r)
    if "events" in inc:
        rows = db.all("select id, at, text from app.run_events where run_id = %s and id > %s order by id limit 200", (run_id, since))
        out["events"] = [{"id": e["id"], "at": iso(e["at"]), "text": e["text"]} for e in rows]
    if "leads" in inc:
        rows = db.all(
            "select * from app.leads where run_id = %s and status not in ('new', 'failed') order by fit desc nulls last limit %s",
            (run_id, max(1, min(leadsLimit, 50))),
        )
        out["leads"] = [lead_row(x) for x in rows]
    if "profile" in inc:
        out["profile"] = r["result"]
    return out
