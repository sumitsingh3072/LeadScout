"""Public opt-out link, in every email: GET shows a confirm page, POST opts out. Mail apps'
one-click unsubscribe (RFC 8058) POSTs to the same URL."""

from __future__ import annotations

from html import escape

from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from leadscout import db
from leadscout.services.security import unsign

router = APIRouter()

PAGE = """<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title><style>body{{font:16px/1.5 system-ui,sans-serif;max-width:520px;margin:80px auto;padding:0 20px;color:#111}}
button{{font:inherit;padding:10px 18px;border-radius:8px;border:1px solid #111;background:#ffe600;cursor:pointer}}</style></head>
<body><h1>{title}</h1>{body}</body></html>"""


def _page(title: str, body: str, status: int = 200) -> HTMLResponse:
    return HTMLResponse(PAGE.format(title=escape(title), body=body), status_code=status)


@router.get("/u/{token}", include_in_schema=False)
def confirm(token: str):
    if not unsign(token):
        return _page("Link not valid", "<p>This opt-out link is broken or too old.</p>", 400)
    return _page("Stop these emails?", f'<p>You won\'t get more emails from this sender through LeadScout.</p>'
                 f'<form method="post" action="{escape(token)}"><button type="submit">Opt out</button></form>')


@router.post("/u/{token}", include_in_schema=False)
def opt_out(token: str):
    data = unsign(token)
    if not data:
        return _page("Link not valid", "<p>This opt-out link is broken or too old.</p>", 400)
    db.run(
        "insert into app.suppressions (workspace_id, email_hash) values (%s, %s) on conflict do nothing",
        (data["w"], data["h"]),
    )
    return _page("You're opted out", "<p>You won't get more emails from this sender through LeadScout.</p>")
