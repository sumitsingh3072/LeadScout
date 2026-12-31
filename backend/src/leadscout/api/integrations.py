"""7. POST /integrations/{provider}, and the public OAuth callback for mailboxes."""

from __future__ import annotations

import logging
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field

from leadscout import db
from leadscout.api.deps import Ctx, active_ctx
from leadscout.config import settings
from leadscout.services import mail, notify
from leadscout.services.security import UnsafeUrl, encrypt, sign, unsign
from leadscout.worker import outbox

log = logging.getLogger(__name__)
router = APIRouter()

Provider = Literal["gmail", "outlook", "slack", "sheets", "n8n"]
MAILBOXES = ("gmail", "outlook")


class IntegrationIn(BaseModel):
    url: str | None = Field(default=None, max_length=500)
    active: bool = True


@router.post("/integrations/{provider}")
def connect(provider: Provider, body: IntegrationIn, c: Ctx = Depends(active_ctx)):
    if not body.active:
        db.run("delete from app.integrations where workspace_id = %s and provider = %s", (c.wid, provider))
        return {"status": "off"}

    if provider in MAILBOXES:
        state = sign({"w": c.wid, "p": provider}, ttl_seconds=600)
        try:
            return {"authorizeUrl": mail.authorize_url(provider, state)}
        except mail.MailError as e:
            raise HTTPException(400, str(e)) from e

    if not body.url:
        raise HTTPException(400, "Paste a link first.")
    try:
        config = notify.validate(provider, body.url)
        label = notify.test(provider, config)
    except (notify.NotifyError, UnsafeUrl) as e:
        raise HTTPException(400, str(e)) from e
    except Exception as e:  # noqa: BLE001 - network trouble on the other side
        log.warning("integration test failed: %s", e)
        raise HTTPException(400, f"Couldn't reach {provider}. Check the link and try again.") from e
    db.run(
        """
        insert into app.integrations (workspace_id, provider, status, label, config) values (%s, %s, 'connected', %s, %s)
        on conflict (workspace_id, provider) do update set status = 'connected', label = excluded.label, config = excluded.config, updated_at = now()
        """,
        (c.wid, provider, label, db.j(config)),
    )
    if provider == "n8n":
        outbox.after_change(c.wid)
    return {"status": "connected", "test": "sent", "label": label}


@router.get("/integrations/{provider}/callback", include_in_schema=False)
def oauth_callback(provider: Literal["gmail", "outlook"], code: str | None = None, state: str | None = None, error: str | None = None):
    back = f"{settings().app_url}/"
    data = unsign(state or "")
    if error or not code or not data or data.get("p") != provider:
        return RedirectResponse(f"{back}?mailbox=cancelled#account", status_code=302)
    try:
        refresh, address = mail.exchange_code(provider, code)
    except mail.MailError as e:
        log.warning("mailbox connect failed: %s", e)
        return RedirectResponse(f"{back}?mailbox=error#account", status_code=302)
    with db.tx() as conn:
        # One mailbox at a time.
        conn.execute("delete from app.integrations where workspace_id = %s and provider in ('gmail', 'outlook')", (data["w"],))
        conn.execute(
            "insert into app.integrations (workspace_id, provider, status, label, token_enc) values (%s, %s, 'connected', %s, %s)",
            (data["w"], provider, address, encrypt(refresh)),
        )
    outbox.after_change(data["w"])
    return RedirectResponse(f"{back}?mailbox=connected#account", status_code=302)
