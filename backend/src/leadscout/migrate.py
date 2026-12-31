"""Applies backend/migrations/*.sql in order, each in its own transaction: `python -m leadscout.migrate`."""

from __future__ import annotations

import os
from pathlib import Path

import psycopg


def folder() -> Path:
    here = Path(__file__).resolve()
    # In the image migrations sit next to the package; in the repository, next to src/.
    return next(p / "migrations" for p in here.parents if (p / "migrations").is_dir())


def migrate(url: str) -> list[str]:
    done: list[str] = []
    with psycopg.connect(url, autocommit=True, prepare_threshold=None) as c:
        c.execute("create table if not exists public.schema_migrations (name text primary key, applied_at timestamptz not null default now())")
        applied = {r[0] for r in c.execute("select name from public.schema_migrations").fetchall()}
        for f in sorted(folder().glob("*.sql")):
            if f.name in applied:
                continue
            with c.transaction():
                c.execute(f.read_text(encoding="utf-8"))
                c.execute("insert into public.schema_migrations (name) values (%s)", (f.name,))
            done.append(f.name)
    return done


if __name__ == "__main__":
    from leadscout.dev import load_env

    load_env(Path(__file__).resolve().parents[2] / ".env")
    address = os.environ.get("DATABASE_URL")
    if not address:
        raise SystemExit("DATABASE_URL is not set")
    names = migrate(address)
    print("Applied: " + ", ".join(names) if names else "The database is up to date.")
