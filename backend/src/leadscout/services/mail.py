"""Sending from the user's own mailbox: Gmail API or Microsoft Graph. Users connect with OAuth;
we keep only an encrypted refresh token with send permission, never inbox access."""

from __future__ import annotations

import base64
from email.message import EmailMessage
from email.utils import formataddr
from urllib.parse import urlencode

import httpx

from leadscout.config import settings

GOOGLE_SCOPES = "openid email https://www.googleapis.com/auth/gmail.send"
MS_SCOPES = "offline_access User.Read Mail.Send"


class MailError(Exception):
    pass


def callback_url(provider: str) -> str:
    return f"{settings().api_url}/api/v1/integrations/{provider}/callback"


def authorize_url(provider: str, state: str) -> str:
    s = settings()
    if provider == "gmail":
        if not s.google_client_id:
            raise MailError("Gmail sending is not configured on this server.")
        return "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode({
            "client_id": s.google_client_id, "redirect_uri": callback_url("gmail"), "response_type": "code",
            "scope": GOOGLE_SCOPES, "access_type": "offline", "prompt": "consent", "state": state,
        })
    if not s.ms_client_id:
        raise MailError("Outlook sending is not configured on this server.")
    return "https://login.microsoftonline.com/common/oauth2/v2.0/authorize?" + urlencode({
        "client_id": s.ms_client_id, "redirect_uri": callback_url("outlook"), "response_type": "code",
        "response_mode": "query", "scope": MS_SCOPES, "state": state,
    })


def _token(provider: str, data: dict) -> dict:
    s = settings()
    if provider == "gmail":
        url, extra = "https://oauth2.googleapis.com/token", {"client_id": s.google_client_id, "client_secret": s.google_client_secret}
    else:
        url, extra = "https://login.microsoftonline.com/common/oauth2/v2.0/token", {
            "client_id": s.ms_client_id, "client_secret": s.ms_client_secret, "scope": MS_SCOPES,
        }
    r = httpx.post(url, data={**data, **extra}, timeout=15)
    if r.status_code != 200:
        raise MailError(f"{provider} token request failed: {r.text[:200]}")
    return r.json()


def exchange_code(provider: str, code: str) -> tuple[str, str]:
    """Returns (refresh_token, mailbox address)."""
    t = _token(provider, {"grant_type": "authorization_code", "code": code, "redirect_uri": callback_url(provider)})
    if not t.get("refresh_token"):
        raise MailError("No refresh token came back. Remove LeadScout's access in your account settings and connect again.")
    headers = {"Authorization": f"Bearer {t['access_token']}"}
    if provider == "gmail":
        me = httpx.get("https://openidconnect.googleapis.com/v1/userinfo", headers=headers, timeout=10).json()
        address = me.get("email", "")
    else:
        me = httpx.get("https://graph.microsoft.com/v1.0/me", headers=headers, timeout=10).json()
        address = me.get("mail") or me.get("userPrincipalName", "")
    return t["refresh_token"], address


def access_token(provider: str, refresh_token: str) -> str:
    return _token(provider, {"grant_type": "refresh_token", "refresh_token": refresh_token})["access_token"]


def send(provider: str, refresh_token: str, *, sender: str, sender_name: str | None, to: str, subject: str, body: str,
         unsubscribe_url: str | None = None) -> None:
    token = access_token(provider, refresh_token)
    footer = f"\n\n--\nNot interested? Opt out: {unsubscribe_url}" if unsubscribe_url else ""
    if provider == "gmail":
        msg = EmailMessage()
        msg["From"] = formataddr((sender_name or "", sender))
        msg["To"] = to
        msg["Subject"] = subject
        if unsubscribe_url:
            msg["List-Unsubscribe"] = f"<{unsubscribe_url}>"
            msg["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click"
        msg.set_content(body + footer)
        raw = base64.urlsafe_b64encode(msg.as_bytes()).decode()
        r = httpx.post("https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
                       headers={"Authorization": f"Bearer {token}"}, json={"raw": raw}, timeout=20)
    else:
        # Graph only allows custom headers that start with x-, so the opt-out link lives in the body.
        r = httpx.post("https://graph.microsoft.com/v1.0/me/sendMail", headers={"Authorization": f"Bearer {token}"}, timeout=20, json={
            "message": {
                "subject": subject,
                "body": {"contentType": "Text", "content": body + footer},
                "toRecipients": [{"emailAddress": {"address": to}}],
            },
            "saveToSentItems": True,
        })
    if r.status_code >= 300:
        raise MailError(f"{provider} send failed ({r.status_code}): {r.text[:200]}")
