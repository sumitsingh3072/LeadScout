"""Small security helpers: token encryption, signed links, and a check that a URL we are about
to fetch points at the public internet (user-supplied webhooks and lead websites)."""

from __future__ import annotations

import base64
import hashlib
import hmac
import ipaddress
import json
import socket
import time
from urllib.parse import urlsplit

from cryptography.fernet import Fernet

from leadscout.config import settings


def encrypt(text: str) -> str:
    return Fernet(settings().fernet_key.encode()).encrypt(text.encode()).decode()


def decrypt(token: str) -> str:
    return Fernet(settings().fernet_key.encode()).decrypt(token.encode()).decode()


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def sign(payload: dict, ttl_seconds: int | None = None) -> str:
    """A compact signed token: base64(json).signature. Used for opt-out links and OAuth state."""
    if ttl_seconds:
        payload = {**payload, "exp": int(time.time()) + ttl_seconds}
    body = _b64(json.dumps(payload, separators=(",", ":")).encode())
    mac = hmac.new(settings().link_secret.encode(), body.encode(), hashlib.sha256).digest()[:16]
    return f"{body}.{_b64(mac)}"


def unsign(token: str) -> dict | None:
    try:
        body, mac = token.split(".", 1)
        want = hmac.new(settings().link_secret.encode(), body.encode(), hashlib.sha256).digest()[:16]
        if not hmac.compare_digest(want, _unb64(mac)):
            return None
        data = json.loads(_unb64(body))
    except (ValueError, json.JSONDecodeError):
        return None
    if "exp" in data and data["exp"] < time.time():
        return None
    return data


def email_hash(email: str) -> str:
    return hashlib.sha256(email.strip().lower().encode()).hexdigest()


class UnsafeUrl(ValueError):
    pass


def check_public_url(url: str) -> str:
    """Reject anything but http(s) to a public address, so user-supplied URLs cannot reach
    internal services. Returns the URL unchanged when it is safe."""
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise UnsafeUrl("Only http and https links are allowed.")
    try:
        infos = socket.getaddrinfo(parts.hostname, parts.port or (443 if parts.scheme == "https" else 80))
    except socket.gaierror as e:
        raise UnsafeUrl(f"Can't resolve {parts.hostname}.") from e
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if not ip.is_global:
            raise UnsafeUrl("That address is not on the public internet.")
    return url
