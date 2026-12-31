"""5. GET /leads[/{id}] and 6. POST /leads."""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field, model_validator

from leadscout import db
from leadscout.api.deps import Ctx, active_ctx, ctx, parse_include
from leadscout.services import gemini, quota
from leadscout.services.export import leads_xlsx
from leadscout.store import counts, iso, lead_detail, lead_row, next_send_slot, run_summary
from leadscout.worker import outbox

router = APIRouter()

SORTS = {"fit": "fit desc nulls last, id", "newest": "created_at desc, id", "company": "lower(company), id"}


def _filters(c: Ctx, run: str | None, segment: str | None, minFit: int | None, status: str | None, q: str | None) -> tuple[str, dict, dict | None]:
    where = ["l.workspace_id = %(w)s"]
    params: dict = {"w": c.wid}
    run_row = None
    if run == "latest":
        run_row = db.one("select * from app.runs where workspace_id = %s and kind = 'scout' order by started_at desc limit 1", (c.wid,))
        if run_row is None:
            where.append("false")
    elif run:
        try:
            UUID(run)
        except ValueError:
            raise HTTPException(400, "run must be 'latest' or a run ID.") from None
        run_row = db.one("select * from app.runs where id = %s and workspace_id = %s", (run, c.wid))
        if run_row is None:
            raise HTTPException(404, "Run not found.")
    if run_row:
        where.append("l.run_id = %(run)s")
        params["run"] = run_row["id"]
    if status:
        where.append("l.status = %(status)s")
        params["status"] = status
    else:
        where.append("l.status not in ('new', 'failed')")
    if minFit:
        where.append("l.fit >= %(minfit)s")
        params["minfit"] = minFit
    if q:
        where.append("(l.company ilike %(q)s or l.why ilike %(q)s or l.city ilike %(q)s)")
        params["q"] = f"%{q.strip()[:80]}%"
    base = " and ".join(where)
    if segment and segment != "All":
        params["segment"] = segment
        return base + " and l.segment = %(segment)s", params, run_row
    return base, params, run_row


@router.get("/leads")
def list_leads(
    run: str | None = None,
    segment: str | None = None,
    minFit: int | None = None,
    status: Literal["review", "approved", "skipped", "sent"] | None = None,
    q: str | None = None,
    sort: Literal["fit", "newest", "company"] = "fit",
    limit: int = 50,
    cursor: str | None = None,
    include: str | None = None,
    format: Literal["json", "xlsx"] = "json",
    c: Ctx = Depends(ctx),
):
    inc = parse_include(include, {"stats", "segments", "run"})
    where, params, run_row = _filters(c, run, segment, minFit, status, q)
    order = SORTS[sort]

    if format == "xlsx":
        rows = db.all(f"select l.* from app.leads l where {where} order by {order} limit 1000", params)
        name = f"leads-run-{run_row['number']}.xlsx" if run_row else "leads.xlsx"
        return Response(
            leads_xlsx(rows),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f'attachment; filename="{name}"'},
        )

    limit = max(1, min(limit, 100))
    offset = int(cursor) if cursor and cursor.isdigit() else 0
    rows = db.all(f"select l.* from app.leads l where {where} order by {order} limit %(lim)s offset %(off)s",
                  {**params, "lim": limit + 1, "off": offset})
    out: dict = {"items": [lead_row(r) for r in rows[:limit]], "next": str(offset + limit) if len(rows) > limit else None}
    if "stats" in inc:
        out["stats"] = counts(c.wid)
    if "segments" in inc:
        # Tab counts use every filter except the segment itself.
        seg_where, seg_params, _ = _filters(c, run, None, minFit, status, q)
        segs = db.all(f"select coalesce(l.segment, 'Other') s, count(*) n from app.leads l where {seg_where} group by 1", seg_params)
        out["segments"] = {"All": sum(r["n"] for r in segs), **{r["s"]: r["n"] for r in segs}}
    if "run" in inc:
        out["run"] = run_summary(run_row) if run_row else None
    return out


@router.get("/leads/{lead_id}")
def get_lead(lead_id: UUID, include: str | None = "signals,draft,company", c: Ctx = Depends(ctx)):
    inc = parse_include(include, {"signals", "draft", "company"})
    r = db.one("select * from app.leads where id = %s and workspace_id = %s", (lead_id, c.wid))
    if r is None:
        raise HTTPException(404, "Lead not found.")
    return lead_detail(r, inc)


class DraftIn(BaseModel):
    subject: str | None = Field(default=None, max_length=200)
    body: str | None = Field(default=None, max_length=5000)
    rewrite: Literal["shorter"] | None = None


class LeadsIn(BaseModel):
    ids: list[UUID] = Field(min_length=1, max_length=200)
    status: Literal["review", "approved", "skipped"] | None = None
    draft: DraftIn | None = None

    @model_validator(mode="after")
    def one_thing(self):
        if self.status is None and self.draft is None:
            raise ValueError("Send a status or a draft.")
        if self.draft is not None and len(self.ids) != 1:
            raise ValueError("A draft change takes exactly one lead ID.")
        return self


@router.post("/leads")
def update_leads(body: LeadsIn, c: Ctx = Depends(active_ctx)):
    ids = [str(i) for i in body.ids]
    with db.tx() as conn:
        rows = conn.execute(
            "select * from app.leads where workspace_id = %s and id = any(%s::uuid[]) and status not in ('new', 'failed') for update",
            (c.wid, ids),
        ).fetchall()
        if len(rows) != len(set(ids)):
            raise HTTPException(404, "Some leads were not found.")

        if body.draft:
            r = rows[0]
            if body.draft.rewrite:
                if not (r["subject"] or r["body"]):
                    raise HTTPException(400, "This lead has no draft to rewrite.")
                try:
                    d = gemini.rewrite_shorter(r["subject"] or "", r["body"] or "")
                except quota.QuotaExceeded:
                    return JSONResponse({"detail": "Today's free AI quota is used up.", "retryAt": quota.resets_at().isoformat()}, status_code=429)
                except gemini.RateLimited:
                    return JSONResponse({"detail": "The AI is busy. Try again in a minute."}, status_code=429)
                subject, text = d.subject, d.body
            else:
                subject = body.draft.subject if body.draft.subject is not None else r["subject"]
                text = body.draft.body if body.draft.body is not None else r["body"]
            conn.execute("update app.leads set subject = %s, body = %s where id = %s", (subject, text, r["id"]))

        if body.status:
            for r in rows:
                if r["status"] == "sent":
                    continue
                send_at = None
                if body.status == "approved" and r["email"] and (r["subject"] or body.draft):
                    send_at = r["send_at"] if r["status"] == "approved" and r["send_at"] else next_send_slot(c.ws, conn)
                conn.execute("update app.leads set status = %s, send_at = %s where id = %s", (body.status, send_at, r["id"]))

        fresh = conn.execute("select * from app.leads where id = any(%s::uuid[])", (ids,)).fetchall()
    if body.status == "approved":
        outbox.after_change(c.wid)
    items = [
        {**lead_row(r), "sendAt": iso(r["send_at"]), "email": r["email"],
         "draft": {"subject": r["subject"], "body": r["body"]} if body.draft else None}
        for r in fresh
    ]
    return {"items": items, "counts": counts(c.wid)}
