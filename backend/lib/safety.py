"""Abuse controls: spreadsheet-safe cells and in-memory per-client rate limits."""

import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request

RISKY = ("=", "+", "-", "@", "\t", "\r")


def safe_cell(v):
    """Neutralise spreadsheet formula injection: text starting with a formula char is forced to text."""
    if isinstance(v, str) and v.startswith(RISKY):
        return "'" + v
    return v


_hits: dict[str, deque] = defaultdict(deque)


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")
    return fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "unknown")


def rate_limit(bucket: str, max_calls: int, window_s: int):
    """FastAPI dependency: at most `max_calls` per `window_s` seconds per signed-in person (IP only as a fallback)."""
    async def dep(request: Request) -> None:
        member = getattr(request.state, "member", None)  # set by lib.auth.current_member
        who = f"user:{member['user_id']}" if member else f"ip:{client_ip(request)}"
        key = f"{bucket}:{who}"
        now = time.monotonic()
        q = _hits[key]
        while q and now - q[0] > window_s:
            q.popleft()
        if len(q) >= max_calls:
            retry = int(window_s - (now - q[0])) + 1
            raise HTTPException(429, f"Too many requests — please wait {retry}s and try again.",
                                headers={"Retry-After": str(retry)})
        q.append(now)
    return dep
