"""Scout run: plan searches, find businesses, research each one, then finish.

plan       one Gemini call -> searches -> sources -> new leads (dedupe by domain) -> one research job per lead
research   fetch the site, RDAP, one Gemini call -> fit, reasons, segment, draft; counters move on
finish     the research job that sees processed = found closes the run and posts the results
"""

from __future__ import annotations

import logging

from leadscout import db
from leadscout.services import gemini, jobs, quota, sources
from leadscout.services.gemini import STRONG_FIT
from leadscout.services.sources import Candidate
from leadscout.services.web import best_email, domain_of, read_site
from leadscout.store import RunConflict, create_run, event
from leadscout.worker import finish

log = logging.getLogger(__name__)


def scheduled(workspace_id: str) -> None:
    """From EventBridge Scheduler: start a scout run if the workspace is ready."""
    ws = db.one("select * from app.workspaces where id = %s", (workspace_id,))
    if not ws or not ws["active"] or not (ws["profile"] or {}).get("offer"):
        return
    if quota.left_today() < 5:
        log.info("skipping scheduled run for %s: quota nearly used", workspace_id)
        return
    try:
        run = create_run(workspace_id, "scout", trigger="schedule", limit=min(50, quota.left_today()))
    except RunConflict:
        return
    event(str(run["id"]), "Run started by your schedule.")
    jobs.send({"kind": "plan", "runId": str(run["id"])})


def plan(run_id: str) -> None:
    run = db.one("update app.runs set status = 'running', phase = 'planning' where id = %s and status = 'queued' returning *", (run_id,))
    if run is None:
        return
    ws = db.one("select * from app.workspaces where id = %s", (run["workspace_id"],))
    profile = ws["profile"] or {}
    limit = run["lead_limit"] or 50
    event(run_id, f"Run {run['number']} started from your saved profile.")
    try:
        searches = gemini.plan_searches(_public_profile(profile), limit).searches[:6]
    except gemini.RateLimited:
        db.run("update app.runs set status = 'queued', phase = 'queued' where id = %s", (run_id,))
        raise
    except quota.QuotaExceeded:
        finish.close(run_id, capped=True)
        return
    except Exception as e:  # noqa: BLE001 - a bad key or model name must not leave the run stuck
        log.exception("planning failed")
        fail(run_id, f"Couldn't plan searches: {str(e)[:160]}")
        return
    event(run_id, f"Planned {len(searches)} searches.")

    db.run("update app.runs set phase = 'finding' where id = %s", (run_id,))
    found: list[Candidate] = []
    for s in searches:
        try:
            if s.source == "places":
                found += sources.places(s.text, s.location)
            elif s.source == "osm":
                found += sources.osm(s.osm_key, s.osm_value, s.location)
            else:
                found += sources.web(s.text, s.location)
        except Exception as e:  # noqa: BLE001 - one source failing shouldn't stop the run
            log.warning("search failed %s: %s", s, e)
            event(run_id, f"A {s.source} search failed; carrying on.")
    excluded = {domain_of(x) for x in (profile.get("exclude") or "").replace(",", "\n").split() if "." in x}
    own = domain_of(profile.get("website") or "")
    found = [f for f in found if f.site and domain_of(f.site) not in excluded | {own}]

    lead_ids: list[str] = []
    with db.tx() as c:
        for cand in found:
            if len(lead_ids) >= limit:
                break
            row = c.execute(
                """
                insert into app.leads (workspace_id, run_id, dedupe_key, source, company, site, city, facts, signals)
                values (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                on conflict (workspace_id, dedupe_key) do nothing returning id
                """,
                (run["workspace_id"], run_id, cand.dedupe_key, cand.source, cand.company, cand.site, cand.city,
                 db.j(cand.facts), db.j(cand.signals)),
            ).fetchone()
            if row:
                lead_ids.append(str(row["id"]))
        c.execute("update app.runs set found = %s, phase = 'researching' where id = %s", (len(lead_ids), run_id))
    skipped = len(found) - len(lead_ids)
    event(run_id, f"Found {len(lead_ids)} new businesses" + (f" and skipped {skipped} seen before." if skipped else "."))
    if not lead_ids:
        finish.close(run_id)
        return
    jobs.send_many({"kind": "research", "runId": run_id, "leadId": i} for i in lead_ids)


def research(run_id: str, lead_id: str) -> None:
    run = db.one("select * from app.runs where id = %s", (run_id,))
    lead = db.one("select * from app.leads where id = %s and status = 'new'", (lead_id,))
    if run is None or lead is None or run["status"] != "running":
        return  # already done, or the run stopped at the quota
    ws = db.one("select profile from app.workspaces where id = %s", (run["workspace_id"],))

    strong = drafted = 0
    try:
        home, pages = read_site(lead["site"], max_pages=3)
        domain = domain_of(home.url)
        since = sources.domain_since(domain)
        signals = list(lead["signals"] or [])
        if home.tools:
            signals.append({"text": "Uses " + ", ".join(home.tools), "source": "Site scripts", "when": "Current"})
        facts = list(lead["facts"] or []) + ([{"k": "Domain since", "v": since}] if since else [])
        brief = {"company": lead["company"], "site": home.url, "city": lead["city"], "facts": facts, "signals": signals}
        a = gemini.assess_lead(_public_profile(ws["profile"] or {}), brief, "\n\n".join(pages.values()))
    except gemini.RateLimited:
        raise  # job goes back on the queue; nothing counted yet
    except quota.QuotaExceeded:
        event(run_id, "Today's free AI quota ran out. The leads found so far are in your inbox.")
        finish.close(run_id, capped=True)
        return
    except Exception as e:  # noqa: BLE001 - a broken website fails one lead, not the run
        log.info("research failed for %s: %s", lead["site"], e)
        db.run("update app.leads set status = 'failed' where id = %s", (lead_id,))
    else:
        signals += [{"text": r.text, "source": r.source, "when": "Current"} for r in a.reasons[:5]]
        strong = int(a.fit >= STRONG_FIT)
        drafted = int(bool(a.subject and a.body))
        db.run(
            """
            update app.leads set status = 'review', fit = %s, confidence = %s, segment = %s, why = %s, industry = %s, size = %s,
                   founded = %s, email = %s, signals = %s, facts = %s, subject = %s, body = %s
            where id = %s
            """,
            (a.fit, a.confidence, a.segment, a.why[:140], a.industry[:80], a.size[:40], since,
             best_email(home.emails, domain), db.j(signals), db.j(facts), a.subject or None, a.body or None, lead_id),
        )
    counters = db.one(
        "update app.runs set processed = processed + 1, strong = strong + %s, drafted = drafted + %s where id = %s returning processed, found",
        (strong, drafted, run_id),
    )
    if counters and counters["processed"] >= counters["found"]:
        finish.close(run_id)


def fail(run_id: str, why: str) -> None:
    db.run("update app.runs set status = 'failed', phase = 'failed', error = %s, finished_at = now() where id = %s and status in ('queued', 'running')", (why, run_id))
    event(run_id, why)


def _public_profile(p: dict) -> dict:
    """What Gemini needs to know about the seller."""
    return {k: p.get(k) for k in ("website", "offer", "businessType", "industries", "sizes", "regions", "signals", "exclude")}
