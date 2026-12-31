"""Settings, read once per cold start from environment variables. infra/template.yaml sets them on
Lambda; locally they come from backend/.env (see leadscout.dev)."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from functools import lru_cache


@dataclass(frozen=True)
class Settings:
    database_url: str
    neon_auth_base_url: str           # Neon Auth address, ends in /auth; for the JWKS
    gemini_api_key: str
    gemini_model_flash: str           # profile from website
    gemini_model_lite: str            # plan, score + draft, rewrite
    daily_ai_cap: int                 # app-wide Gemini calls per Pacific day
    fernet_key: str                   # encrypts mailbox refresh tokens
    link_secret: str                  # signs opt-out links and OAuth state
    app_url: str                      # where the UI lives, for redirects
    api_url: str                      # public API origin, for OAuth callbacks and opt-out links
    jobs_queue_url: str               # empty locally = run jobs in-process
    scheduler_group: str
    scheduler_role_arn: str
    jobs_queue_arn: str
    google_places_key: str = ""
    tavily_key: str = ""
    google_client_id: str = ""        # Gmail sending (OAuth client of type Web)
    google_client_secret: str = ""
    ms_client_id: str = ""            # Outlook sending (Entra app)
    ms_client_secret: str = ""
    sheets_service_account: str = ""  # JSON key of the service account sheets are shared with
    contact_email: str = ""           # sent in User-Agent to OpenStreetMap, as its usage policy asks
    cors_origins: list[str] = field(default_factory=list)
    commit_sha: str = "local"


@lru_cache
def settings() -> Settings:
    g = lambda k, d="": os.environ.get(k) or d  # noqa: E731 - an empty value means not set
    return Settings(
        database_url=g("DATABASE_URL"),
        neon_auth_base_url=g("NEON_AUTH_BASE_URL").rstrip("/"),
        gemini_api_key=g("GEMINI_API_KEY"),
        gemini_model_flash=g("GEMINI_MODEL_FLASH", "gemini-flash-latest"),
        gemini_model_lite=g("GEMINI_MODEL_LITE", "gemini-flash-lite-latest"),
        daily_ai_cap=int(g("DAILY_AI_CAP", "450")),
        fernet_key=g("FERNET_KEY"),
        link_secret=g("LINK_SECRET", "dev-only-secret"),
        app_url=g("APP_URL", "http://localhost:5174").rstrip("/"),
        api_url=g("API_URL", "http://localhost:8000").rstrip("/"),
        jobs_queue_url=g("JOBS_QUEUE_URL"),
        jobs_queue_arn=g("JOBS_QUEUE_ARN"),
        scheduler_group=g("SCHEDULER_GROUP", "leadscout"),
        scheduler_role_arn=g("SCHEDULER_ROLE_ARN"),
        google_places_key=g("GOOGLE_PLACES_KEY"),
        tavily_key=g("TAVILY_KEY"),
        google_client_id=g("GOOGLE_CLIENT_ID"),
        google_client_secret=g("GOOGLE_CLIENT_SECRET"),
        ms_client_id=g("MS_CLIENT_ID"),
        ms_client_secret=g("MS_CLIENT_SECRET"),
        sheets_service_account=g("SHEETS_SERVICE_ACCOUNT"),
        contact_email=g("CONTACT_EMAIL"),
        commit_sha=g("COMMIT_SHA", "local"),
        cors_origins=[o.strip() for o in g("CORS_ORIGINS", "http://localhost:5174").split(",") if o.strip()],
    )
