"""Short-lived key/value + counters. Redis when available, in-process fallback otherwise."""
import threading
import time

from .config import get_settings


class _Memory:
    def __init__(self):
        self._d: dict[str, tuple[str, float | None]] = {}
        self._lock = threading.Lock()

    def _live(self, k):
        v = self._d.get(k)
        if v and v[1] is not None and v[1] < time.time():
            self._d.pop(k, None)
            return None
        return v

    def set(self, k, v, ttl):
        with self._lock:
            self._d[k] = (v, time.time() + ttl if ttl else None)

    def get(self, k):
        with self._lock:
            v = self._live(k)
            return v[0] if v else None

    def pop(self, k):
        with self._lock:
            v = self._live(k)
            self._d.pop(k, None)
            return v[0] if v else None

    def incr(self, k, ttl):
        with self._lock:
            v = self._live(k)
            n = int(v[0]) + 1 if v else 1
            exp = v[1] if v else time.time() + ttl
            self._d[k] = (str(n), exp)
            return n

    def ttl(self, k):
        with self._lock:
            v = self._live(k)
            return max(0, int(v[1] - time.time())) if v and v[1] else 0

    def delete(self, k):
        with self._lock:
            self._d.pop(k, None)

    def clear(self):
        with self._lock:
            self._d.clear()


class _Redis:
    def __init__(self, url):
        import redis

        self.r = redis.Redis.from_url(url, decode_responses=True)
        self.r.ping()

    def set(self, k, v, ttl):
        self.r.set(k, v, ex=ttl)

    def get(self, k):
        return self.r.get(k)

    def pop(self, k):
        return self.r.getdel(k)

    def incr(self, k, ttl):
        p = self.r.pipeline()
        p.incr(k)
        p.expire(k, ttl, nx=True)
        return int(p.execute()[0])

    def ttl(self, k):
        return max(0, self.r.ttl(k))

    def delete(self, k):
        self.r.delete(k)

    def clear(self):
        pass


def _build():
    url = get_settings().redis_url
    if url:
        try:
            return _Redis(url)
        except Exception:  # Redis down -> degrade gracefully in dev
            import logging

            logging.getLogger("app").warning("Redis unavailable, using in-memory store")
    return _Memory()


store = _build()
