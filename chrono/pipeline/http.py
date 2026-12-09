"""Polite HTTP client for Wikimedia APIs.

* One request at a time per host, with a minimum gap between requests.
* Honours Retry-After on 429/503, and MediaWiki's maxlag/ratelimited errors.
* Caches every successful response on disk (chrono/.cache, not committed), so a
  rerun of the pipeline never asks Wikimedia for the same thing twice.
"""
from __future__ import annotations

import hashlib
import json
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

USER_AGENT = "chrono-trivia-pipeline/0.1 (offline question-bank builder; low request rate)"
CACHE_DIR = Path(__file__).resolve().parent.parent / ".cache" / "http"
MIN_GAP_SECONDS = {"en.wikipedia.org": 0.2, "www.wikidata.org": 0.05, "query.wikidata.org": 1.0}

_locks: dict[str, threading.Lock] = {}
_last: dict[str, float] = {}


def _throttle(host: str) -> threading.Lock:
    lock = _locks.setdefault(host, threading.Lock())
    return lock


def get_text(url: str, params: dict | None = None, **kw) -> str:
    return get_json(url, params, raw=True, **kw)


def get_json(url: str, params: dict | None = None, *, tries: int = 10, cache: bool = True, raw: bool = False):
    if params:
        url = url + "?" + urllib.parse.urlencode(params)
    key = hashlib.sha256(url.encode()).hexdigest()
    path = CACHE_DIR / key[:2] / f"{key}.json"
    if cache and path.exists():
        return path.read_text() if raw else json.loads(path.read_text())
    host = urllib.parse.urlsplit(url).hostname or ""
    delay = 5.0
    last: Exception | None = None
    for _ in range(tries):
        with _throttle(host):  # space out request starts; requests themselves run in parallel
            wait = _last.get(host, 0) + MIN_GAP_SECONDS.get(host, 0.5) - time.monotonic()
            if wait > 0:
                time.sleep(wait)
            _last[host] = time.monotonic()
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "*/*" if raw else "application/json",
                                                   "Accept-Encoding": "identity"})
        retry_after = None
        try:
            with urllib.request.urlopen(req, timeout=90) as resp:
                body = resp.read()
            if raw:
                if cache:
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_bytes(body)
                return body.decode("utf-8")
            data = json.loads(body)
            err = data.get("error") if isinstance(data, dict) else None
            if err and err.get("code") in {"maxlag", "ratelimited"}:
                raise RuntimeError(err.get("code"))
            if cache:
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(body)
            return data
        except urllib.error.HTTPError as exc:
            last = exc
            ra = exc.headers.get("Retry-After") if exc.headers else None
            retry_after = float(ra) if ra and ra.isdigit() else None
            if exc.code not in (429, 500, 502, 503, 504):
                raise
        except (urllib.error.URLError, json.JSONDecodeError, RuntimeError, TimeoutError) as exc:
            last = exc
        sleep_for = max(retry_after or 0, delay)
        print(f"  [{host}] retry in {sleep_for:.0f}s: {last}", file=sys.stderr)
        time.sleep(sleep_for)
        delay = min(delay * 2, 300)
    raise RuntimeError(f"giving up on {url[:160]}: {last}")
