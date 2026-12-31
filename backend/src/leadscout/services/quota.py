"""App-wide Gemini quota. The free tier counts requests per Google Cloud project, so every
workspace shares one daily budget. It resets at midnight Pacific time, like Google's."""

from __future__ import annotations

from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from leadscout import db
from leadscout.config import settings

PACIFIC = ZoneInfo("America/Los_Angeles")


class QuotaExceeded(Exception):
    """Today's app-wide Gemini budget is used up."""


def today() -> datetime.date:
    return datetime.now(PACIFIC).date()


def resets_at() -> datetime:
    return datetime.combine(today() + timedelta(days=1), time(0), PACIFIC)


def reserve(n: int = 1) -> None:
    """Count n calls against today's budget, or raise QuotaExceeded. Atomic across Lambdas."""
    row = db.one(
        """
        insert into app.usage_daily as u (day, calls) values (%(d)s, %(n)s)
        on conflict (day) do update set calls = u.calls + %(n)s where u.calls + %(n)s <= %(cap)s
        returning calls
        """,
        {"d": today(), "n": n, "cap": settings().daily_ai_cap},
    )
    if row is None:
        raise QuotaExceeded


def used_today() -> int:
    row = db.one("select calls from app.usage_daily where day = %s", (today(),))
    return row["calls"] if row else 0


def left_today() -> int:
    return max(0, settings().daily_ai_cap - used_today())
