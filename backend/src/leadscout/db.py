"""Postgres access. Neon's pooled address runs PgBouncer in transaction mode, so prepared
statements are turned off."""

from __future__ import annotations

from contextlib import contextmanager
from typing import Any, Iterator

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

from leadscout.config import settings

_pool: ConnectionPool | None = None


def pool() -> ConnectionPool:
    global _pool
    if _pool is None:
        # Neon drops connections when it goes to sleep, and Lambda freezes between requests, so
        # each connection is checked before it is handed out.
        _pool = ConnectionPool(
            settings().database_url,
            min_size=0,
            max_size=4,
            open=True,
            max_idle=120,
            check=ConnectionPool.check_connection,
            kwargs={"prepare_threshold": None, "row_factory": dict_row, "autocommit": False},
        )
    return _pool


@contextmanager
def tx() -> Iterator[psycopg.Connection]:
    """One transaction; commits on success, rolls back on error."""
    with pool().connection() as c:
        yield c


def all(sql: str, params: Any = None, c: psycopg.Connection | None = None) -> list[dict]:
    if c is not None:
        return c.execute(sql, params).fetchall()
    with tx() as c2:
        return c2.execute(sql, params).fetchall()


def one(sql: str, params: Any = None, c: psycopg.Connection | None = None) -> dict | None:
    rows = all(sql, params, c)
    return rows[0] if rows else None


def run(sql: str, params: Any = None, c: psycopg.Connection | None = None) -> int:
    if c is not None:
        return c.execute(sql, params).rowcount
    with tx() as c2:
        return c2.execute(sql, params).rowcount


def j(value: Any) -> Jsonb:
    return Jsonb(value)


def reset_pool() -> None:
    """For tests."""
    global _pool
    if _pool is not None:
        _pool.close()
    _pool = None
