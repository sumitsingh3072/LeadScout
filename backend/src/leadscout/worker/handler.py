"""The worker Lambda. SQS delivers one job at a time, at most two in parallel, which keeps
Gemini under its free per-minute limit. A 429 puts the job back on the queue for a minute."""

from __future__ import annotations

import json
import logging
from functools import lru_cache

from leadscout.config import settings
from leadscout.services.gemini import RateLimited
from leadscout.worker import outbox, profile, scout

logging.basicConfig(level=logging.INFO)
log = logging.getLogger(__name__)

RETRY_SECONDS = 60


def dispatch(job: dict) -> None:
    kind = job.get("kind")
    if kind == "profile":
        profile.read_website(job["runId"])
    elif kind == "plan":
        scout.plan(job["runId"])
    elif kind == "research":
        scout.research(job["runId"], job["leadId"])
    elif kind == "scout":
        scout.scheduled(job["workspaceId"])
    elif kind == "outbox":
        outbox.tick()
    elif kind == "daily":
        outbox.daily()
    else:
        log.warning("unknown job %s", job)


@lru_cache
def _sqs():
    import boto3

    return boto3.client("sqs")


def handler(event: dict, context=None) -> dict:
    failures = []
    for rec in event.get("Records", []):
        try:
            dispatch(json.loads(rec["body"]))
        except RateLimited:
            log.info("Gemini rate limit; retrying in %ss", RETRY_SECONDS)
            try:
                _sqs().change_message_visibility(QueueUrl=settings().jobs_queue_url, ReceiptHandle=rec["receiptHandle"], VisibilityTimeout=RETRY_SECONDS)
            except Exception:  # noqa: BLE001
                log.exception("could not shorten visibility")
            failures.append({"itemIdentifier": rec["messageId"]})
        except Exception:
            log.exception("job failed: %s", rec.get("body"))
            failures.append({"itemIdentifier": rec["messageId"]})  # retried, then the dead-letter queue
    return {"batchItemFailures": failures}
