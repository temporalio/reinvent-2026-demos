"""Cached public main revision; GitHub must never block station polling."""
import re
import threading
import time
from urllib.request import Request, urlopen


def fetch_main():
    request = Request(
        'https://api.github.com/repos/temporalio/reinvent-2026-demos/commits/main',
        headers={'Accept': 'application/vnd.github.sha', 'User-Agent': 'Temporal-Booth-Control'})
    with urlopen(request, timeout=5) as response:
        raw = response.read(65537)
    if len(raw) > 65536:
        raise ValueError('Oversized revision response')
    # GitHub returns plain SHA for this media type.
    sha = raw.decode().strip()
    if not re.fullmatch('[a-f0-9]{40}', sha):
        raise ValueError('Invalid main revision')
    return sha


class MainRevision:
    def __init__(self, fetch=fetch_main, clock=time.time):
        self.fetch, self.clock = fetch, clock
        self.lock = threading.Lock()
        self.sha, self.checked_at, self.attempted_at = None, None, None
        self.busy, self.error = False, False

    def snapshot(self):
        with self.lock:
            now = self.clock()
            if not self.busy and (self.attempted_at is None or now-self.attempted_at >= 60):
                self.busy = True
                self.attempted_at = now
                threading.Thread(target=self.refresh, daemon=True).start()
            return {'sha': self.sha, 'checked_at': self.checked_at,
                    'checking': self.busy, 'error': self.error,
                    'stale': self.checked_at is None or self.error or now-self.checked_at > 120}

    def refresh(self):
        try:
            sha = self.fetch()
            if not isinstance(sha, str) or not re.fullmatch('[a-f0-9]{40}', sha):
                raise ValueError('Invalid main revision')
            with self.lock:
                self.sha, self.checked_at, self.error = sha, int(self.clock()), False
        except Exception:
            with self.lock:
                self.error = True
        finally:
            with self.lock:
                self.busy = False
