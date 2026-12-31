"""Send approved emails whose slot has come, and pass approved leads to n8n. It runs when the next
email is due rather than on a timer, so the database can sleep in between. A daily run picks up
anything that was missed."""

from __future__ import annotations

import logging

from leadscout import db
from leadscout.config import settings
from leadscout.services import jobs, mail, notify, scheduler
from leadscout.services.security import decrypt, email_hash, sign
from leadscout.store import merged_settings

log = logging.getLogger(__name__)
BATCH = 40


def tick() -> None:
    send_due()
    push_approved()
    plan_next()


def daily() -> None:
    db.run("delete from app.run_events where at < now() - interval '90 days'")
    tick()


def plan_next() -> None:
    """Set the wake-up for the next approved email that has a working mailbox."""
    row = db.one(
        """
        select min(l.send_at) at from app.leads l
        join app.workspaces w on w.id = l.workspace_id and w.active
        join app.integrations i on i.workspace_id = l.workspace_id and i.provider in ('gmail', 'outlook') and i.status = 'connected'
        where l.status = 'approved' and l.sent_at is null and l.email is not null
        """
    )
    if row and row["at"]:
        try:
            scheduler.wake_outbox(row["at"])
        except Exception:  # noqa: BLE001 - the change is saved; the daily run still sends it
            log.exception("could not plan the next outbox run")


def after_change(workspace_id: str) -> None:
    """Call after leads are approved or a connection is added."""
    if db.one("select 1 from app.integrations where workspace_id = %s and provider = 'n8n' and status = 'connected'", (workspace_id,)):
        jobs.send({"kind": "outbox"})  # n8n gets approved leads right away
    else:
        plan_next()


def send_due() -> None:
    with db.tx() as c:
        due = c.execute(
            """
            select l.*, w.owner_name, w.settings, i.provider, i.label mailbox, i.token_enc
            from app.leads l
            join app.workspaces w on w.id = l.workspace_id and w.active
            join app.integrations i on i.workspace_id = l.workspace_id and i.provider in ('gmail', 'outlook') and i.status = 'connected'
            where l.status = 'approved' and l.sent_at is null and l.send_at <= now() and l.email is not null
            order by l.send_at limit %s
            for update of l skip locked
            """,
            (BATCH,),
        ).fetchall()
        for l in due:
            h = email_hash(l["email"])
            if c.execute("select 1 from app.suppressions where workspace_id = %s and email_hash = %s", (l["workspace_id"], h)).fetchone():
                c.execute("update app.leads set status = 'skipped', send_at = null where id = %s", (l["id"],))
                continue
            signature = merged_settings({"settings": l["settings"]})["sending"].get("signature") or ""
            unsubscribe = f"{settings().api_url}/api/v1/u/{sign({'w': str(l['workspace_id']), 'h': h})}"
            try:
                mail.send(l["provider"], decrypt(l["token_enc"]), sender=l["mailbox"], sender_name=l["owner_name"], to=l["email"],
                          subject=l["subject"] or "", body=(l["body"] or "") + (f"\n\n{signature}" if signature else ""),
                          unsubscribe_url=unsubscribe)
            except mail.MailError as e:
                log.warning("send failed for lead %s: %s", l["id"], e)
                c.execute("update app.integrations set status = 'error' where workspace_id = %s and provider = %s", (l["workspace_id"], l["provider"]))
                continue
            c.execute("update app.leads set status = 'sent', sent_at = now() where id = %s", (l["id"],))


def push_approved() -> None:
    rows = db.all(
        """
        select l.*, i.config from app.leads l
        join app.integrations i on i.workspace_id = l.workspace_id and i.provider = 'n8n' and i.status = 'connected'
        where l.status in ('approved', 'sent') and l.pushed_at is null limit 100
        """
    )
    for l in rows:
        try:
            notify.post_json(l["config"]["url"], {"event": "lead.approved", "lead": {
                "company": l["company"], "site": l["site"], "email": l["email"], "city": l["city"], "segment": l["segment"],
                "fit": l["fit"], "why": l["why"], "signals": l["signals"], "subject": l["subject"], "body": l["body"]}})
        except Exception as e:  # noqa: BLE001
            log.warning("n8n push failed: %s", e)
            continue
        db.run("update app.leads set pushed_at = now() where id = %s", (l["id"],))
