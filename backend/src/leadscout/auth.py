"""Neon Auth access tokens. The browser signs in with Neon Auth (a code by email, or Google) and
sends a 15-minute token; the API checks its signature against Neon Auth's public keys."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from functools import lru_cache
from urllib.parse import urlsplit

import jwt

from leadscout.config import settings


@dataclass(frozen=True)
class User:
    id: str
    email: str
    name: str | None
    avatar_url: str | None


class AuthError(Exception):
    pass


@lru_cache
def _jwks() -> jwt.PyJWKClient:
    return jwt.PyJWKClient(f"{settings().neon_auth_base_url}/.well-known/jwks.json", cache_keys=True, lifespan=3600)


def _issuer() -> str:
    """Neon signs tokens with the address's origin, without the path."""
    u = urlsplit(settings().neon_auth_base_url)
    return f"{u.scheme}://{u.netloc}"


def verify(token: str) -> User:
    try:
        key = _jwks().get_signing_key_from_jwt(token).key
        claims = jwt.decode(token, key, algorithms=["EdDSA"], audience=_issuer(), issuer=_issuer(),
                            options={"require": ["exp", "sub", "iss", "aud"]})
        user_id = str(uuid.UUID(claims["sub"]))
    except (jwt.PyJWTError, ValueError) as e:
        raise AuthError(str(e)) from e
    if claims.get("role") == "anonymous" or not claims.get("email") or claims.get("emailVerified") is not True:
        raise AuthError("no verified email address")
    return User(id=user_id, email=claims["email"].lower(), name=claims.get("name") or None, avatar_url=claims.get("image") or None)
