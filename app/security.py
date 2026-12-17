"""Passwords, session tokens and a small rate limiter."""

import hashlib
import secrets
import threading
import time
from collections import defaultdict, deque

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import HTTPException, Request

_hasher = PasswordHasher()  # Argon2id with the library's current defaults
# Verified when an email is unknown, so both cases take about the same time.
_DUMMY_HASH = _hasher.hash(secrets.token_urlsafe(16))


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, stored_hash: str | None) -> bool:
    try:
        _hasher.verify(stored_hash or _DUMMY_HASH, password)
    except (VerificationError, InvalidHashError):
        return False
    return stored_hash is not None


def needs_rehash(stored_hash: str) -> bool:
    return _hasher.check_needs_rehash(stored_hash)


def new_session_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    # The token is 256 random bits, so a fast hash is enough here. Passwords are not
    # random, which is why they need Argon2 instead.
    return hashlib.sha256(token.encode()).hexdigest()


class RateLimiter:
    """Sliding window kept in memory.

    Limits apply per process and reset on restart. That fits the single-process deployment
    this project documents. With several processes, move the counters to shared storage.
    """

    def __init__(self, limit: int, window_seconds: int) -> None:
        self.limit = limit
        self.window = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def hit(self, key: str) -> None:
        now = time.monotonic()
        with self._lock:
            if len(self._hits) > 10_000:  # bound memory if many addresses call us
                self._hits = defaultdict(
                    deque, {k: v for k, v in self._hits.items() if v[-1] > now - self.window}
                )
            hits = self._hits[key]
            while hits and hits[0] <= now - self.window:
                hits.popleft()
            if len(hits) >= self.limit:
                retry = int(self.window - (now - hits[0])) + 1
                raise HTTPException(
                    429,
                    "Too many attempts. Wait a little and try again.",
                    headers={"Retry-After": str(retry)},
                )
            hits.append(now)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


login_by_ip = RateLimiter(limit=20, window_seconds=900)
login_by_email = RateLimiter(limit=10, window_seconds=900)
register_by_ip = RateLimiter(limit=5, window_seconds=3600)
writes_by_user = RateLimiter(limit=240, window_seconds=60)


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"
