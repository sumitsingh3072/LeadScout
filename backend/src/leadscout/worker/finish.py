"""Close a run once, then post results: Slack summary, Sheets rows, n8n event and the digest."""

from __future__ import annotations

import logging

from leadscout import db
from leadscout.config import settings
from leadscout.services import mail, notify
from leadscout.services.gemini import STRONG_FIT
from leadscout.services.security import decrypt
from leadscout.store import event, merged_settings

log = logging.getLogger(__name__)


def close(run_id: str, capped: bool = False) -> None:
    status = "capped" if capped else "done"
    run = db.one(
        "update app.runs set status = %s, phase = 'done', finished_at = now() where id = %s and status = 'running' returning *",
        (status, run_id),
    )
    if run is None:
        return  # someone else closed it
    segs = db.all(
        "select segment, count(*) n from app.leads where run_id = %s and status = 'review' and segment is not null group by segment", (run_id,)
    )
    db.run("update app.runs set segments = %s where id = %s", (db.j({s["segment"]: s["n"] for s in segs}), run_id))
    event(run_id, f"Done: {run['processed']} read, {run['strong']} strong fits, {run['drafted']} emails drafted.")
    try:
        post_results(run)
    except Exception:  # noqa: BLE001 - outputs are best effort
        log.exception("posting results failed for run %s", run_id)


def post_results(run: dict) -> None:
    ws = db.one("select * from app.workspaces where id = %s", (run["workspace_id"],))
    ints = {r["provider"]: r for r in db.all("select * from app.integrations where workspace_id = %s and status = 'connected'", (ws["id"],))}
    top = db.all(
        "select * from app.leads where run_id = %s and fit >= %s and status = 'review' order by fit desc limit 100", (run["id"], STRONG_FIT)
    )
    inbox = f"{settings().app_url}/#inbox"
    summary = f"LeadScout run {run['number']}: {run['processed']} businesses read, {run['strong']} strong fits."

    def safely(name, fn):
        try:
            fn()
        except Exception as e:  # noqa: BLE001
            log.warning("%s failed: %s", name, e)
            db.run("update app.integrations set status = 'error', updated_at = now() where workspace_id = %s and provider = %s", (ws["id"], name))

    if "slack" in ints:
        lines = "\n".join(f"• *{l['company']}* ({l['fit']}): {l['why']}" for l in top[:5])
        safely("slack", lambda: notify.post_json(ints["slack"]["config"]["url"], {"text": f"{summary}\n{lines}\n<{inbox}|Open the inbox>"}))
    if "sheets" in ints:
        rows = [[l["company"], l["site"], l["city"], l["segment"], l["fit"], l["why"], l["subject"], str(l["created_at"].date())] for l in top]
        safely("sheets", lambda: notify.append_rows(ints["sheets"]["config"]["sheetId"], rows))
    if "n8n" in ints:
        payload = {"event": "run.finished", "run": {"number": run["number"], "read": run["processed"], "strong": run["strong"]},
                   "leads": [{"company": l["company"], "site": l["site"], "fit": l["fit"], "why": l["why"], "segment": l["segment"]} for l in top]}
        safely("n8n", lambda: notify.post_json(ints["n8n"]["config"]["url"], payload))

    box = next((ints[p] for p in ("gmail", "outlook") if p in ints), None)
    if box and merged_settings(ws)["digest"].get("on") and run["strong"]:
        body = summary + "\n\n" + "\n".join(f"{l['fit']}  {l['company']}: {l['why']}" for l in top[:10]) + f"\n\nReview and approve: {inbox}"
        safely(box["provider"], lambda: mail.send(
            box["provider"], decrypt(box["token_enc"]), sender=box["label"], sender_name="LeadScout",
            to=ws["owner_email"], subject=f"{run['strong']} strong fits from run {run['number']}", body=body,
        ))
