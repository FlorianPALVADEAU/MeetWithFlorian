"""What must survive between two requests: conversations for 30 minutes, and counters.

Vercel can answer each request from another process, so they live in Redis there. On a computer, memory is enough.
"""
import os
import time
from typing import Protocol


class Store(Protocol):
    """The five commands used, with the names and arguments of the `redis` package."""

    def get(self, name: str) -> str | None: ...
    def set(self, name: str, value: str, ex: int) -> object: ...
    def delete(self, name: str) -> object: ...
    def incr(self, name: str) -> int: ...
    def expire(self, name: str, time: int) -> object: ...


class Memory:
    def __init__(self):
        self.values: dict[str, tuple[str, float]] = {}

    def get(self, name):
        value, end = self.values.get(name, (None, 0))
        return value if time.monotonic() < end else None

    def set(self, name, value, ex):
        now = time.monotonic()
        self.values = {k: v for k, v in self.values.items() if now < v[1]} | {name: (value, now + ex)}

    def delete(self, name):
        self.values.pop(name, None)

    def incr(self, name):
        count = int(self.get(name) or 0) + 1
        self.values[name] = (str(count), self.values[name][1] if count > 1 else float("inf"))
        return count

    def expire(self, name, time_):
        self.values[name] = (self.values[name][0], time.monotonic() + time_)


def build_store() -> Store:
    # On Vercel, a missing database must stop the deployment: memory would lose conversations at random.
    url = os.environ["REDIS_URL"] if os.getenv("VERCEL") else os.getenv("REDIS_URL")
    if not url:
        return Memory()
    from redis import Redis

    return Redis.from_url(url, decode_responses=True, socket_timeout=3, socket_connect_timeout=3, health_check_interval=30)


def count(store: Store, name: str, seconds: int) -> int:
    """Adds one to a counter that starts again after this time."""
    total = store.incr(name)
    if total == 1:
        store.expire(name, seconds)
    return total
