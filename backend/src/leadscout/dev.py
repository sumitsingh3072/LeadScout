"""Local server: `python -m leadscout.dev` from backend/src.

Loads backend/.env, serves the API on :8000, runs jobs in-process (no JOBS_QUEUE_URL) and ticks
the outbox every minute."""

from __future__ import annotations

import logging
import os
import threading
import time
from pathlib import Path


def load_env(path: Path) -> None:
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def outbox_loop() -> None:
    from leadscout.worker import outbox

    while True:
        time.sleep(60)
        try:
            outbox.tick()
        except Exception:  # noqa: BLE001
            logging.exception("outbox tick failed")


def main() -> None:
    load_env(Path(__file__).resolve().parents[2] / ".env")
    import uvicorn

    threading.Thread(target=outbox_loop, daemon=True).start()
    uvicorn.run("leadscout.api.app:app", host="127.0.0.1", port=int(os.environ.get("PORT", "8000")), reload=False)


if __name__ == "__main__":
    main()
