"""
In-memory sliding-window per-IP rate limiter for FastAPI endpoints.
Returns HTTP 429 with Retry-After header when threshold is exceeded.
"""

import time
from collections import defaultdict, deque
from fastapi import HTTPException, Request

_BUCKETS: dict[str, deque[float]] = defaultdict(deque)


def reset_rate_limits() -> None:
    _BUCKETS.clear()


def rate_limit(max_requests: int, window_seconds: int = 60, scope: str = "default"):
    def _dependency(request: Request) -> None:
        client_ip = request.client.host if request.client else "127.0.0.1"
        key = f"{scope}:{client_ip}"
        now = time.monotonic()
        bucket = _BUCKETS[key]

        while bucket and now - bucket[0] >= window_seconds:
            bucket.popleft()

        if len(bucket) >= max_requests:
            retry_after = max(1, int(window_seconds - (now - bucket[0])))
            raise HTTPException(
                status_code=429,
                detail=f"Too many requests. Please try again in {retry_after} seconds.",
                headers={"Retry-After": str(retry_after)},
            )

        bucket.append(now)

    return _dependency
