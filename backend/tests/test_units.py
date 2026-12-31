from __future__ import annotations

import pytest

from leadscout.services import notify, scheduler, security, web


def test_signed_tokens():
    t = security.sign({"w": "abc", "h": "123"})
    assert security.unsign(t) == {"w": "abc", "h": "123"}
    body, mac = t.split(".")
    assert security.unsign(body + "x." + mac) is None
    assert security.unsign("garbage") is None
    assert security.unsign(security.sign({"a": 1}, ttl_seconds=-5)) is None


def test_encryption_round_trip():
    assert security.decrypt(security.encrypt("refresh-token")) == "refresh-token"


@pytest.mark.parametrize("url", ["http://127.0.0.1/", "http://169.254.169.254/latest/meta-data", "http://10.0.0.5/", "ftp://example.com/", "http://[::1]/"])
def test_private_urls_are_refused(url):
    with pytest.raises(security.UnsafeUrl):
        security.check_public_url(url)


def test_page_parsing():
    html = """<html><head><title>Alpha Logistics</title><meta name="description" content="Freight in Pune">
    <script src="https://js.hs-scripts.com/123.js"></script></head><body>
    <nav>menu</nav><p>Write to <a href="mailto:hello@alpha.example?subject=hi">us</a> or ops@alpha.example.</p>
    <a href="/careers">Careers</a><a href="/blog/post">Blog</a><a href="https://other.example/about">x</a></body></html>"""
    p = web.parse("https://alpha.example/", html)
    assert p.title == "Alpha Logistics" and p.description == "Freight in Pune"
    assert p.tools == ["HubSpot"]
    assert p.emails == ["hello@alpha.example", "ops@alpha.example"]
    assert p.links == ["https://alpha.example/careers"]
    assert "menu" not in p.text
    assert web.best_email(p.emails, "alpha.example") == "hello@alpha.example"
    assert web.best_email(["jo@gmail.com", "info@alpha.example"], "alpha.example") == "info@alpha.example"


def test_domain_helpers():
    assert web.domain_of("https://www.Alpha.example/path") == "alpha.example"
    assert web.domain_of("alpha.example") == "alpha.example"
    assert web.normalize("alpha.example") == "https://alpha.example"


def test_link_validation():
    assert notify.validate("sheets", "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/edit")["sheetId"] == "1AbCdEfGhIjKlMnOpQrStUvWxYz012345"
    with pytest.raises(notify.NotifyError):
        notify.validate("sheets", "https://example.com/sheet")


def test_schedule_expression():
    assert scheduler.cron_for("weekday", "08:00") == "cron(0 8 ? * MON-FRI *)"
    assert scheduler.cron_for("day", "18:45") == "cron(45 18 ? * * *)"
    assert scheduler.cron_for("week", "09:05") == "cron(5 9 ? * MON *)"


def _token(key, **over):
    import time

    import jwt

    now = int(time.time())
    claims = {"sub": "00000000-0000-0000-0000-000000000001", "email": "Maya@Fleetwise.example", "emailVerified": True, "name": "Maya",
              "iss": "https://ep-test.neonauth.example", "aud": "https://ep-test.neonauth.example", "iat": now, "exp": now + 900, **over}
    return jwt.encode(claims, key, algorithm="EdDSA")


def test_neon_tokens(monkeypatch):
    from types import SimpleNamespace

    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

    from leadscout import auth

    key = Ed25519PrivateKey.generate()
    monkeypatch.setattr(auth, "_jwks", lambda: SimpleNamespace(get_signing_key_from_jwt=lambda t: SimpleNamespace(key=key.public_key())))
    user = auth.verify(_token(key))
    assert (user.email, user.name) == ("maya@fleetwise.example", "Maya")
    bad = [_token(Ed25519PrivateKey.generate()), _token(key, exp=1), _token(key, iss="https://other.example"), _token(key, aud="https://other.example"),
           _token(key, emailVerified=False), _token(key, email=""), _token(key, role="anonymous"), _token(key, sub="not-an-id")]
    for t in bad:
        with pytest.raises(auth.AuthError):
            auth.verify(t)


class FakeScheduler:
    class exceptions:
        class ResourceNotFoundException(Exception): ...
        class ConflictException(Exception): ...

    def __init__(self):
        self.saved, self.clashes = {}, 0

    def update_schedule(self, **a):
        if self.clashes:
            self.clashes -= 1
            raise self.exceptions.ConflictException
        if a["Name"] not in self.saved:
            raise self.exceptions.ResourceNotFoundException
        self.saved[a["Name"]] = a

    def create_schedule(self, **a):
        self.saved[a["Name"]] = a


def test_outbox_wake_up(monkeypatch):
    import dataclasses
    from datetime import datetime, timedelta, timezone

    from leadscout import config

    fake = FakeScheduler()
    s = dataclasses.replace(config.settings(), scheduler_role_arn="role", jobs_queue_arn="queue")
    monkeypatch.setattr(scheduler, "settings", lambda: s)
    monkeypatch.setattr(scheduler, "_client", lambda: fake)
    monkeypatch.setattr(scheduler.time, "sleep", lambda n: None)
    scheduler.wake_outbox(datetime(2099, 1, 2, 9, 30, tzinfo=timezone(timedelta(hours=5, minutes=30))))
    assert fake.saved["outbox"]["ScheduleExpression"] == "at(2099-01-02T04:00:00)"
    fake.clashes = 2
    scheduler.wake_outbox(datetime(2020, 1, 1, tzinfo=timezone.utc))  # overdue: a minute from now, never in the past
    at = datetime.strptime(fake.saved["outbox"]["ScheduleExpression"], "at(%Y-%m-%dT%H:%M:%S)").replace(tzinfo=timezone.utc)
    assert timedelta(seconds=30) < at - datetime.now(timezone.utc) <= timedelta(seconds=61)
