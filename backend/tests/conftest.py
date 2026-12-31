"""Tests run against a real Postgres (Docker is enough):

    docker run -d --rm --name leadscout-test-pg -e POSTGRES_PASSWORD=test -p 55432:5432 postgres:17-alpine

Gemini, lead sources and website fetches are faked; everything else (SQL, quota, the API, the
worker jobs) is the real code."""

from __future__ import annotations

import os
import sys
from pathlib import Path
from types import SimpleNamespace

import psycopg
import pytest
from cryptography.fernet import Fernet

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

ADMIN_URL = os.environ.get("TEST_DATABASE_URL", "postgresql://postgres:test@localhost:55432/postgres")
TEST_DB = "leadscout_test"
TEST_URL = ADMIN_URL.rsplit("/", 1)[0] + f"/{TEST_DB}"

os.environ.update({
    "DATABASE_URL": TEST_URL,
    "NEON_AUTH_BASE_URL": "https://ep-test.neonauth.example/neondb/auth",
    "GEMINI_API_KEY": "test",
    "FERNET_KEY": Fernet.generate_key().decode(),
    "LINK_SECRET": "test-secret",
    "APP_URL": "http://app.test",
    "API_URL": "http://api.test",
    "JOBS_QUEUE_URL": "",
    "DAILY_AI_CAP": "450",
})


@pytest.fixture(scope="session", autouse=True)
def database():
    try:
        admin = psycopg.connect(ADMIN_URL, autocommit=True, connect_timeout=3)
    except psycopg.OperationalError:
        pytest.exit(f"No test Postgres at {ADMIN_URL}. See tests/conftest.py.", returncode=2)
    admin.execute(f"drop database if exists {TEST_DB} with (force)")
    admin.execute(f"create database {TEST_DB}")
    admin.close()
    from leadscout.migrate import migrate

    assert migrate(TEST_URL) == ["001_init.sql"]
    assert migrate(TEST_URL) == []  # safe to run on every deploy
    yield
    from leadscout import db

    db.reset_pool()


@pytest.fixture(autouse=True)
def clean(database):
    from leadscout import db
    from leadscout.config import settings

    settings.cache_clear()
    db.run("truncate app.workspaces, app.usage_daily cascade")
    yield


from leadscout.auth import User  # noqa: E402

USER = User(id="00000000-0000-0000-0000-000000000001", email="maya@fleetwise.example", name="Maya Rao", avatar_url=None)
OTHER = User(id="00000000-0000-0000-0000-000000000002", email="sam@other.example", name="Sam", avatar_url=None)


# ---------- fakes ----------

class FakeGemini:
    """Answers each response schema with a fixed object. Leads named 'Alpha…' are strong fits."""

    def __init__(self):
        self.calls = 0
        self.rate_limit_next = False
        self.models = SimpleNamespace(generate_content=self.generate_content)

    def generate_content(self, model, contents, config):
        from google.genai import errors
        from leadscout.services import gemini as g

        self.calls += 1
        if self.rate_limit_next:
            self.rate_limit_next = False
            raise errors.ClientError(429, {"error": {"code": 429, "message": "slow down", "status": "RESOURCE_EXHAUSTED"}})
        schema = config.response_schema
        if schema is g.ProfileDraft:
            out = g.ProfileDraft(offer="Route planning software for delivery fleets", business_type="b2b",
                                 industries=["Logistics"], sizes=["11–50"], regions=["Pune, India"], signals=["hiring"])
        elif schema is g.SearchPlan:
            out = g.SearchPlan(searches=[g.Search(source="web", text="logistics firms", location="Pune, India", osm_key="", osm_value="")])
        elif schema is g.Assessment:
            strong = '"company": "Alpha' in contents
            out = g.Assessment(
                is_business=True, fit=86 if strong else 41, confidence=0.8, segment="Growing" if strong else "Established",
                why="Hiring dispatchers and still plans routes in spreadsheets", reasons=[g.Reason(text="Hiring 3 dispatchers", source="Careers page")],
                industry="Logistics", size="51–200", subject="Routes for your new depot" if strong else "x", body="Hi team, ..." if strong else "x",
            )
        elif schema is g.Draft:
            out = g.Draft(subject="Routes, quickly", body="Short version.")
        else:
            raise AssertionError(schema)
        return SimpleNamespace(parsed=out, text=None, prompt_feedback=None)


@pytest.fixture
def fake_gemini(monkeypatch):
    from leadscout.services import gemini

    fake = FakeGemini()
    monkeypatch.setattr(gemini, "_client", lambda: fake)
    return fake


@pytest.fixture
def fake_web(monkeypatch):
    from leadscout.services import sources, web
    from leadscout.services.sources import Candidate
    from leadscout.worker import profile, scout

    found = [
        Candidate(company="Alpha Logistics", source="web", site="https://alpha.example", city="Pune"),
        Candidate(company="Beta Freight", source="web", site="https://www.beta.example", city="Pune"),
        Candidate(company="Gamma Movers", source="web", site="https://gamma.example", city="Pune"),
    ]
    state = {"found": found}
    monkeypatch.setattr(sources, "web", lambda text, location, limit=10: list(state["found"]))
    monkeypatch.setattr(sources, "places", lambda *a, **k: [])
    monkeypatch.setattr(sources, "osm", lambda *a, **k: [])
    monkeypatch.setattr(sources, "domain_since", lambda d: "2019")

    def read_site(site, max_pages=4):
        d = web.domain_of(site)
        page = web.Page(url=f"https://{d}", title=d, emails=[f"sales@{d}"], tools=["HubSpot"])
        return page, {page.url: f"{d} moves freight across Pune."}

    monkeypatch.setattr(scout, "read_site", read_site)
    monkeypatch.setattr(profile, "read_site", read_site)
    return state


@pytest.fixture
def inline_jobs(monkeypatch):
    """Run queued jobs synchronously, in order, as the worker would."""
    from leadscout.services import jobs
    from leadscout.worker.handler import dispatch

    queue: list[dict] = []
    state = {"draining": False, "log": queue}

    def send_many(items):
        queue.extend(items)
        if state["draining"]:
            return
        state["draining"] = True
        try:
            while queue:
                dispatch(queue.pop(0))
        finally:
            state["draining"] = False

    monkeypatch.setattr(jobs, "send_many", send_many)
    return state


@pytest.fixture
def client(monkeypatch):
    from fastapi.testclient import TestClient

    from leadscout.api import deps
    from leadscout.auth import AuthError

    users = {"t-user": USER, "t-other": OTHER}

    def verify(token):
        if token not in users:
            raise AuthError("bad token")
        return users[token]

    monkeypatch.setattr(deps, "verify", verify)
    from leadscout.api.app import app

    c = TestClient(app)
    c.headers["Authorization"] = "Bearer t-user"
    return c


@pytest.fixture
def ready(client):
    """A workspace with a confirmed profile."""
    r = client.post("/api/v1/workspace", json={"profile": {
        "website": "https://fleetwise.example/", "offer": "Route planning for delivery fleets", "businessType": "b2b",
        "industries": ["Logistics"], "sizes": ["11–50", "bogus"], "regions": ["Pune, India"], "signals": ["hiring"], "status": "confirmed",
    }})
    assert r.status_code == 200, r.text
    return client
