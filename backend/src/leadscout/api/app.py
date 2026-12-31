"""The API Lambda: FastAPI behind Mangum. The site passes /api/v1 on to its function URL."""

from __future__ import annotations

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from mangum import Mangum

from leadscout import db
from leadscout.api import integrations, leads, public, runs, workspace
from leadscout.config import settings

logging.basicConfig(level=logging.INFO)

app = FastAPI(title="LeadScout API", version="1.0.0", docs_url="/api/v1/docs", openapi_url="/api/v1/openapi.json")

if settings().cors_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings().cors_origins,
        allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type"],
        expose_headers=["Content-Disposition"],
    )


for r in (workspace.router, runs.router, leads.router, integrations.router, public.router):
    app.include_router(r, prefix="/api/v1")


@app.get("/api/v1/health", include_in_schema=False)
def health():
    db.one("select 1")
    return {"ok": True, "commit": settings().commit_sha}


handler = Mangum(app, lifespan="off")
