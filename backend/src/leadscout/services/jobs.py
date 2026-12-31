"""Background jobs. On AWS they go to the SQS jobs queue, which feeds the worker Lambda two at
a time. Locally (no JOBS_QUEUE_URL) they run in a background thread, so the whole app works with
just `uvicorn`."""

from __future__ import annotations

import json
import logging
import threading
import time
from functools import lru_cache
from typing import Iterable

from leadscout.config import settings

log = logging.getLogger(__name__)

# Job shapes: {"kind": "profile", "runId"} | {"kind": "plan", "runId"} | {"kind": "research", "runId", "leadId"}
#             {"kind": "scout", "workspaceId"} (from EventBridge Scheduler)
#             {"kind": "outbox"} (when an email is due) | {"kind": "daily"} (once a day)


@lru_cache
def _sqs():
    import boto3

    return boto3.client("sqs")


def send(*jobs: dict) -> None:
    send_many(jobs)


def send_many(jobs: Iterable[dict]) -> None:
    jobs = list(jobs)
    if not jobs:
        return
    url = settings().jobs_queue_url
    if not url:
        _run_locally(jobs)
        return
    for i in range(0, len(jobs), 10):
        batch = [{"Id": str(n), "MessageBody": json.dumps(j)} for n, j in enumerate(jobs[i : i + 10])]
        res = _sqs().send_message_batch(QueueUrl=url, Entries=batch)
        if res.get("Failed"):
            raise RuntimeError(f"SQS refused {len(res['Failed'])} jobs: {res['Failed'][0].get('Message')}")


_local_lock = threading.Lock()


def _run_locally(jobs: list[dict]) -> None:
    from leadscout.worker.handler import dispatch  # imported late: worker imports this module

    from leadscout.services.gemini import RateLimited

    def go():
        with _local_lock:  # one at a time, like a slow queue
            for j in jobs:
                for attempt in range(4):
                    try:
                        dispatch(j)
                        break
                    except RateLimited:
                        log.info("Gemini rate limit; local retry in 60s")
                        time.sleep(60)
                    except Exception:  # noqa: BLE001
                        log.exception("local job failed: %s", j)
                        break

    threading.Thread(target=go, daemon=True).start()
