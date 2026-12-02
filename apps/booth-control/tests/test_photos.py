"""Synthetic photo transfers exercise pairing scope, resume and durable copies."""
import base64
from contextlib import closing
import hashlib
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from machines import Machines, MachineError, signature

CAPTURE = '2026-12-01-12345678-1234-1234-1234-123456789abc'
PHOTO = b'\xff\xd8' + b'synthetic-photo' * 30000 + b'\xff\xd9'


class PhotoTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.service = Machines(self.temp.name)
        self.counter = 0
        self.now = 1800000000

    def request(self, who, body, *, photo=False, key=None):
        self.counter += 1
        path = '/control-api/machines/' + who + ('/photos' if photo else '')
        key = key or (self.service.key if who == 'operator' else self.service.station_key(who))
        payload, nonce = json.dumps(body), f'{self.counter:032x}'
        result = self.service.handle(path, dict(time=self.now, nonce=nonce, payload=payload, signature=signature(key, 'POST', path, self.now, nonce, payload)), self.now)
        self.assertEqual(result['signature'], signature(key, 'REPLY', path, result['time'], nonce, result['payload']))
        return json.loads(result['payload'])

    def start(self, station='1'):
        self.request('operator', {'action': 'collect-photos', 'target': station})
        return self.request(station, {})['photo_job']

    def transfer(self, job, action, **kw):
        return self.request('1', dict(job=job, action=action, capture=CAPTURE, name='original.jpg', **kw), photo=True)

    def begin(self, job):
        return self.transfer(job, 'begin', size=len(PHOTO), digest=hashlib.sha256(PHOTO).hexdigest())

    def chunk(self, job, offset, data):
        return self.transfer(job, 'chunk', offset=offset, data=base64.b64encode(data).decode())

    def finish(self, job):
        for start in range(self.begin(job)['offset'], len(PHOTO), 200000):
            self.chunk(job, start, PHOTO[start:start+200000])
        self.transfer(job, 'finish')
        self.transfer(job, 'complete')

    def test_resume_restart_duplicate_and_late_strip_collection(self):
        job = self.start()
        self.assertFalse(self.begin(job)['done'])
        self.chunk(job, 0, PHOTO[:200000])
        self.service = Machines(self.temp.name)
        self.assertEqual(self.begin(job)['offset'], 200000)
        self.finish(job)
        target = Path(self.temp.name) / 'photos/booth-1/2026-12-01/12345678-1234-1234-1234-123456789abc/original.jpg'
        self.assertEqual(target.read_bytes(), PHOTO)
        self.assertEqual(target.parent.stat().st_mode & 0o777, 0o770)
        self.assertIsNone(self.request('1', {})['photo_job'])
        report = self.request('operator', {'action': 'status'})['photos']['stations']['1']
        self.assertEqual((report['state'], report['copied']), ('complete', 1))
        job = self.start()
        self.assertTrue(self.begin(job)['done'])
        self.assertEqual(self.request('operator', {'action': 'status'})['photos']['stations']['1']['skipped'], 1)
        # A strip completed since the previous collection is a separate file.
        self.request('1', dict(job=job, action='begin', capture=CAPTURE, name='strip.jpg', size=4, digest=hashlib.sha256(b'\xff\xd8\xff\xd9').hexdigest()), photo=True)
        self.request('1', dict(job=job, action='chunk', capture=CAPTURE, name='strip.jpg', offset=0, data='/9j/2Q=='), photo=True)
        self.request('1', dict(job=job, action='finish', capture=CAPTURE, name='strip.jpg'), photo=True)
        self.transfer(job, 'complete')
        self.assertTrue(target.with_name('strip.jpg').exists())

    def test_other_station_unrequested_upload_path_symlink_and_checksum_rejected(self):
        with self.assertRaises(MachineError):
            self.begin('a'*32)
        job = self.start()
        for who, key in [('2', None), ('1', self.service.station_key('2'))]:
            with self.assertRaises(MachineError):
                self.request(who, dict(job=job, action='complete'), photo=True, key=key)
        for capture, name in [('../secret', 'original.jpg'), (CAPTURE, 'session.json'), (CAPTURE, '../strip.jpg')]:
            with self.assertRaises(MachineError):
                self.request('1', dict(job=job, action='begin', capture=capture, name=name, size=1, digest='a'*64), photo=True)
        self.begin(job)
        with self.assertRaises(MachineError):
            self.chunk(job, 1, b'bad')
        with self.assertRaises(MachineError):
            self.transfer(job, 'complete')
        self.chunk(job, 0, b'bad')
        with self.assertRaises(MachineError):
            self.transfer(job, 'finish')
        parent = Path(self.temp.name) / 'photos/booth-1/2026-12-01/12345678-1234-1234-1234-123456789abc'
        (parent / 'original.part').symlink_to(Path(self.temp.name)/'outside')
        with self.assertRaises(MachineError):
            self.begin(job)

    def test_queue_is_durable_and_does_not_replace_runtime_commands(self):
        self.request('operator', {'action': 'collect-photos', 'target': 'all'})
        self.request('operator', {'action': 'command', 'kind': 'restart', 'target': '1'})
        self.service = Machines(self.temp.name)
        for station in ('1', '2', '3', '4'):
            poll = self.request(station, {})
            self.assertTrue(poll['photo_job'])
        self.assertEqual(self.request('1', {})['command']['kind'], 'restart')
        old = self.request('1', {})['photo_job']
        self.request('operator', {'action': 'collect-photos', 'target': 'all'})
        self.assertEqual(self.request('1', {})['photo_job'], old)

    def test_full_checksum_failure_restarts_and_existing_different_file_is_preserved(self):
        job = self.start()
        self.begin(job)
        bad = b'x' * len(PHOTO)
        for offset in range(0, len(bad), 200000):
            self.chunk(job, offset, bad[offset:offset+200000])
        with self.assertRaisesRegex(MachineError, 'checksum'):
            self.transfer(job, 'finish')
        self.assertEqual(self.begin(job)['offset'], 0)
        self.finish(job)
        target = Path(self.temp.name) / 'photos/booth-1/2026-12-01/12345678-1234-1234-1234-123456789abc/original.jpg'
        target.write_bytes(b'staff copy')
        job = self.start()
        with self.assertRaisesRegex(MachineError, 'different photo'):
            self.begin(job)
        self.assertEqual(target.read_bytes(), b'staff copy')
