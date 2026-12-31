"""EventBridge Scheduler. One schedule per workspace with scheduled scouting on drops
{"kind": "scout", "workspaceId"} on the jobs queue at the chosen time, in the user's time zone.
One more, shared by everyone, wakes the outbox when the next email is due."""

from __future__ import annotations

import json
import logging
import time
from datetime import datetime, timedelta, timezone
from functools import lru_cache

from leadscout.config import settings

log = logging.getLogger(__name__)

DAYS = {"day": "*", "weekday": "MON-FRI", "week": "MON"}


@lru_cache
def _client():
    import boto3

    return boto3.client("scheduler")


def cron_for(every: str, at: str) -> str:
    hour, minute = (int(x) for x in at.split(":"))
    return f"cron({minute} {hour} ? * {DAYS[every]} *)"


def _name(workspace_id: str) -> str:
    return f"scout-{workspace_id}"


def apply(workspace_id: str, schedule: dict, active: bool = True) -> None:
    """Create, update or delete the workspace's schedule to match its settings."""
    s = settings()
    if not s.scheduler_role_arn:
        log.info("scheduler not configured; skipping schedule for %s", workspace_id)
        return
    c = _client()
    if not (active and schedule.get("on")):
        try:
            c.delete_schedule(Name=_name(workspace_id), GroupName=s.scheduler_group)
        except c.exceptions.ResourceNotFoundException:
            pass
        return
    args = dict(
        Name=_name(workspace_id),
        GroupName=s.scheduler_group,
        ScheduleExpression=cron_for(schedule.get("every", "weekday"), schedule.get("at", "08:00")),
        ScheduleExpressionTimezone=schedule.get("tz") or "UTC",
        FlexibleTimeWindow={"Mode": "FLEXIBLE", "MaximumWindowInMinutes": 15},
        Target={
            "Arn": s.jobs_queue_arn,
            "RoleArn": s.scheduler_role_arn,
            "Input": json.dumps({"kind": "scout", "workspaceId": workspace_id}),
        },
        State="ENABLED",
    )
    _put(c, args)


def _put(c, args: dict) -> None:
    """Create or replace a schedule. Two requests can change the same one at once, so a clash is tried again."""
    for attempt in range(4):
        try:
            try:
                c.update_schedule(**args)
            except c.exceptions.ResourceNotFoundException:
                c.create_schedule(**args)
            return
        except c.exceptions.ConflictException:
            if attempt == 3:
                raise
            time.sleep(0.2 * (attempt + 1))


def wake_outbox(due: datetime) -> None:
    """Run the outbox once, when the next email is due. Replaces the time set before."""
    s = settings()
    if not s.scheduler_role_arn:
        return  # locally the outbox ticks every minute
    at = max(due, datetime.now(timezone.utc) + timedelta(minutes=1)).astimezone(timezone.utc)
    _put(_client(), dict(
        Name="outbox",
        GroupName=s.scheduler_group,
        ScheduleExpression=f"at({at:%Y-%m-%dT%H:%M:%S})",
        ScheduleExpressionTimezone="UTC",
        FlexibleTimeWindow={"Mode": "OFF"},
        Target={"Arn": s.jobs_queue_arn, "RoleArn": s.scheduler_role_arn, "Input": json.dumps({"kind": "outbox"})},
        State="ENABLED",
    ))
