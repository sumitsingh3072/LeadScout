from __future__ import annotations

from dataclasses import dataclass

from fastapi import Depends, Header, HTTPException

from leadscout import db
from leadscout.auth import AuthError, User, verify
from leadscout.store import workspace_for


@dataclass
class Ctx:
    user: User
    ws: dict

    @property
    def wid(self) -> str:
        return str(self.ws["id"])


def current_user(authorization: str = Header(default="")) -> User:
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(401, "Sign in first.")
    try:
        return verify(token)
    except AuthError as e:
        raise HTTPException(401, "Your session has expired. Sign in again.") from e


def ctx(user: User = Depends(current_user)) -> Ctx:
    ws = db.one("select * from app.workspaces where owner_id = %s", (user.id,))
    if ws is None or ws["owner_email"] != user.email:
        ws = workspace_for(user)
    return Ctx(user=user, ws=ws)


def active_ctx(c: Ctx = Depends(ctx)) -> Ctx:
    if not c.ws["active"]:
        raise HTTPException(403, "This workspace is deactivated. Reactivate it first.")
    return c


def parse_include(value: str | None, allowed: set[str]) -> set[str]:
    got = {p.strip() for p in (value or "").split(",") if p.strip()}
    bad = got - allowed
    if bad:
        raise HTTPException(400, f"Unknown include: {', '.join(sorted(bad))}. Allowed: {', '.join(sorted(allowed))}.")
    return got
