"""Profile run: read the user's website and draft their ideal customer."""

from __future__ import annotations

import logging

from leadscout import db
from leadscout.services import gemini, quota
from leadscout.services.web import read_site
from leadscout.store import event

log = logging.getLogger(__name__)


def read_website(run_id: str) -> None:
    run = db.one("update app.runs set status = 'running', phase = 'reading' where id = %s and status = 'queued' returning *", (run_id,))
    if run is None:
        return  # already handled (SQS delivers at least once)
    try:
        event(run_id, f"Reading {run['website']}.")
        home, pages = read_site(run["website"], max_pages=6)
        event(run_id, f"Read {len(pages)} pages.")
        db.run("update app.runs set phase = 'drafting' where id = %s", (run_id,))
        draft = gemini.draft_profile(run["website"], pages)
    except gemini.RateLimited:
        db.run("update app.runs set status = 'queued', phase = 'queued' where id = %s", (run_id,))
        raise
    except quota.QuotaExceeded:
        _fail(run_id, "Today's free AI quota is used up. Try again after midnight Pacific time.")
        return
    except Exception as e:  # noqa: BLE001
        log.exception("profile run failed")
        _fail(run_id, f"Couldn't read the website: {str(e)[:160]}")
        return

    profile = {
        "website": run["website"], "offer": draft.offer, "businessType": draft.business_type,
        "industries": draft.industries[:8], "sizes": list(dict.fromkeys(draft.sizes)), "regions": draft.regions[:8],
        "signals": list(dict.fromkeys(draft.signals)), "exclude": "", "pagesRead": list(pages)[:8], "status": "draft",
    }
    with db.tx() as c:
        c.execute("update app.runs set status = 'done', phase = 'done', result = %s, finished_at = now() where id = %s", (db.j(profile), run_id))
        # Keep anything the user already confirmed; only fill an empty or draft profile.
        c.execute(
            "update app.workspaces set profile = %s, updated_at = now() where id = %s and (profile is null or profile->>'status' <> 'confirmed')",
            (db.j(profile), run["workspace_id"]),
        )
        event(run_id, "Drafted your ideal customer.", c)


def _fail(run_id: str, why: str) -> None:
    db.run("update app.runs set status = 'failed', phase = 'failed', error = %s, finished_at = now() where id = %s", (why, run_id))
    event(run_id, why)
