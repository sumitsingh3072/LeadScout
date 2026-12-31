"""Optional outputs connected by URL: Slack incoming webhooks, Google Sheets (shared with our
service account) and n8n webhooks."""

from __future__ import annotations

import json
import re
import time
from functools import lru_cache

import httpx
import jwt

from leadscout.config import settings
from leadscout.services.security import check_public_url

SHEET_RE = re.compile(r"docs\.google\.com/spreadsheets/d/([A-Za-z0-9_-]{20,})")


class NotifyError(Exception):
    pass


def validate(provider: str, url: str) -> dict:
    """Check a pasted link and return the config to store."""
    url = url.strip()
    if provider == "slack":
        if not url.startswith("https://hooks.slack.com/"):
            raise NotifyError("Paste a Slack incoming webhook URL. It starts with https://hooks.slack.com/.")
        return {"url": url}
    if provider == "n8n":
        if not url.startswith("https://"):
            raise NotifyError("The webhook must use https.")
        check_public_url(url)
        return {"url": url}
    if provider == "sheets":
        m = SHEET_RE.search(url)
        if not m:
            raise NotifyError("Paste the link of a Google Sheet.")
        return {"url": url, "sheetId": m.group(1)}
    raise NotifyError(f"Unknown provider {provider}.")


def post_json(url: str, payload: dict) -> None:
    r = httpx.post(url, json=payload, timeout=15)
    if r.status_code >= 300:
        raise NotifyError(f"The webhook answered {r.status_code}.")


# ---------- Google Sheets through a service account ----------

@lru_cache(maxsize=1)
def _sa() -> dict:
    raw = settings().sheets_service_account
    if not raw:
        raise NotifyError("Google Sheets is not configured on this server.")
    return json.loads(raw)


_token_cache: dict[str, tuple[str, float]] = {}


def _sheets_token() -> str:
    cached = _token_cache.get("t")
    if cached and cached[1] > time.time() + 60:
        return cached[0]
    sa = _sa()
    now = int(time.time())
    assertion = jwt.encode(
        {"iss": sa["client_email"], "scope": "https://www.googleapis.com/auth/spreadsheets", "aud": "https://oauth2.googleapis.com/token", "iat": now, "exp": now + 3600},
        sa["private_key"], algorithm="RS256",
    )
    r = httpx.post("https://oauth2.googleapis.com/token", data={"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer", "assertion": assertion}, timeout=15)
    r.raise_for_status()
    tok = r.json()["access_token"]
    _token_cache["t"] = (tok, now + 3500)
    return tok


def sheet_title(sheet_id: str) -> str:
    r = httpx.get(f"https://sheets.googleapis.com/v4/spreadsheets/{sheet_id}", params={"fields": "properties.title"},
                  headers={"Authorization": f"Bearer {_sheets_token()}"}, timeout=15)
    if r.status_code in (403, 404):
        raise NotifyError(f"Can't open that sheet. Share it as Editor with {_sa()['client_email']} and try again.")
    r.raise_for_status()
    return r.json()["properties"]["title"]


SHEET_HEADER = ["Company", "Website", "City", "Segment", "Fit", "Why", "Email subject", "Found"]


def append_rows(sheet_id: str, rows: list[list]) -> None:
    if not rows:
        return
    r = httpx.post(
        f"https://sheets.googleapis.com/v4/spreadsheets/{sheet_id}/values/A1:append",
        params={"valueInputOption": "USER_ENTERED", "insertDataOption": "INSERT_ROWS"},
        headers={"Authorization": f"Bearer {_sheets_token()}"}, json={"values": rows}, timeout=20,
    )
    if r.status_code >= 300:
        raise NotifyError(f"Sheets append failed ({r.status_code}).")


def test(provider: str, config: dict) -> str:
    """Send a test message; returns a label to show on the card."""
    if provider == "slack":
        post_json(config["url"], {"text": "LeadScout is connected. Run summaries will appear here."})
        return "Slack channel"
    if provider == "n8n":
        post_json(config["url"], {"event": "test", "message": "LeadScout is connected."})
        return config["url"].split("/")[2]
    title = sheet_title(config["sheetId"])
    append_rows(config["sheetId"], [SHEET_HEADER])
    return title
