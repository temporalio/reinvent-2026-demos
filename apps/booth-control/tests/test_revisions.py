"""Revision lookups stay cached and cannot delay booth commands."""
import threading
import unittest
from revisions import MainRevision


class RevisionTests(unittest.TestCase):
    def test_nonblocking_single_refresh_and_cached_retry(self):
        started, release, done = threading.Event(), threading.Event(), threading.Event()
        calls = []
        now = [1000]
        def fetch():
            calls.append(1)
            started.set()
            release.wait(2)
            return 'a'*40
        cache = MainRevision(fetch=fetch, clock=lambda: now[0])
        original = cache.refresh
        def refresh():
            try:
                original()
            finally:
                done.set()
        cache.refresh = refresh
        self.assertIsNone(cache.snapshot()['sha'])
        self.assertTrue(started.wait(1))
        self.assertTrue(cache.snapshot()['checking'])
        self.assertEqual(len(calls), 1)
        release.set()
        self.assertTrue(done.wait(2))
        self.assertEqual(cache.snapshot()['sha'], 'a'*40)
        self.assertFalse(cache.snapshot()['stale'])
        self.assertEqual(len(calls), 1)
        now[0] += 61
        done.clear()
        def unavailable():
            raise OSError('offline')
        cache.fetch = unavailable
        cache.snapshot()
        self.assertTrue(done.wait(2))
        result = cache.snapshot()
        self.assertEqual(result['sha'], 'a'*40)
        self.assertEqual(result['checked_at'], 1000)
        self.assertTrue(result['stale'])
        self.assertTrue(result['error'])

    def test_invalid_revision_is_never_published(self):
        cache = MainRevision(fetch=lambda: 'main; arbitrary input')
        cache.refresh()
        self.assertIsNone(cache.sha)
        self.assertTrue(cache.error)
