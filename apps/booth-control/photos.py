"""Operator-requested, station-authenticated JPEG copies on the control laptop."""
import base64
import binascii
import hashlib
import os
from pathlib import Path
import re

MAX_PHOTO = 32 << 20
CHUNK = 256 << 10
CAPTURE = re.compile(r'^(\d{4}-\d{2}-\d{2})-([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$')


class Photos:
    def __init__(self, directory):
        self.directory = Path(directory)

    def setup(self, db):
        db.execute('CREATE TABLE IF NOT EXISTS photo_jobs (station TEXT PRIMARY KEY, id TEXT, state TEXT, error TEXT)')
        db.execute('CREATE TABLE IF NOT EXISTS photo_files (job TEXT, capture TEXT, name TEXT, size INTEGER, digest TEXT, state TEXT, PRIMARY KEY(job,capture,name))')

    def start(self, db, target):
        import secrets
        for station in ('1', '2', '3', '4') if target == 'all' else (target,):
            old = db.execute('SELECT id,state FROM photo_jobs WHERE station=?', (station,)).fetchone()
            if old and old[1] in ('queued', 'running', 'retrying'):
                continue
            if old:
                db.execute('DELETE FROM photo_files WHERE job=?', (old[0],))
            db.execute('INSERT OR REPLACE INTO photo_jobs VALUES (?,?,?,?)', (station, secrets.token_hex(16), 'queued', ''))

    def report(self, db):
        rows = {}
        for station, job, state, error in db.execute('SELECT * FROM photo_jobs'):
            counts = dict(db.execute('SELECT state,count(*) FROM photo_files WHERE job=? GROUP BY state', (job,)))
            rows[station] = dict(id=job, state=state, copied=counts.get('saved', 0), skipped=counts.get('skipped', 0), error=error)
        return {'directory': '~/riv/photos', 'stations': rows}

    def pending(self, db, station):
        row = db.execute("SELECT id FROM photo_jobs WHERE station=? AND state IN ('queued','running','retrying')", (station,)).fetchone()
        return row[0] if row else None

    def target(self, station, capture, name):
        match = CAPTURE.fullmatch(capture) if isinstance(capture, str) else None
        if not match or name not in ('original.jpg', 'strip.jpg'):
            raise ValueError('Invalid photo identifier.')
        from datetime import date
        date.fromisoformat(match[1])
        # Never follow symlinks, including a substituted parent directory.
        directory = self.directory.absolute()
        for parent in (directory, *directory.parents):
            if parent.is_symlink():
                raise ValueError('Photo destination must not contain symlinks.')
        for part in (f'booth-{station}', match[1], match[2]):
            directory = directory / part
            if directory.is_symlink():
                raise ValueError('Photo destination must not contain symlinks.')
            created = not directory.exists()
            directory.mkdir(mode=0o770, parents=True, exist_ok=True)
            if created:
                # Docker's umask otherwise removes the host group's write bit.
                directory.chmod(0o770)
        target = directory / name
        if target.is_symlink() or target.with_suffix('.part').is_symlink():
            raise ValueError('Photo destination must not contain symlinks.')
        return target

    def receive(self, db, station, request):
        job = request.get('job')
        if not job or job != self.pending(db, station):
            raise ValueError('Photo collection is no longer active.')
        action = request.get('action')
        if action in ('complete', 'retry'):
            db.execute('UPDATE photo_jobs SET state=?,error=? WHERE station=?', ('complete' if action == 'complete' else 'retrying', '' if action == 'complete' else 'Transfer interrupted; station will retry.', station))
            if action == 'complete' and db.execute("SELECT 1 FROM photo_files WHERE job=? AND state='pending'", (job,)).fetchone():
                raise ValueError('Photo collection has unfinished files.')
            return {'ok': True}
        capture, name = request.get('capture'), request.get('name')
        target = self.target(station, capture, name)
        partial = target.with_suffix('.part')
        row = db.execute('SELECT size,digest,state FROM photo_files WHERE job=? AND capture=? AND name=?', (job, capture, name)).fetchone()
        if action == 'begin':
            size, digest = request.get('size'), request.get('digest')
            if type(size) is not int or not 0 < size <= MAX_PHOTO or not isinstance(digest, str) or not re.fullmatch('[a-f0-9]{64}', digest):
                raise ValueError('Invalid photo size or checksum.')
            if row and (size, digest) != row[:2]:
                raise ValueError('Photo changed during collection.')
            if not row:
                state = 'pending'
                if target.exists():
                    if target.stat().st_size != size or hashlib.sha256(target.read_bytes()).hexdigest() != digest:
                        raise ValueError('A different photo already exists at this destination.')
                    state = 'skipped'
                partial.unlink(missing_ok=True)
                db.execute('INSERT INTO photo_files VALUES (?,?,?,?,?,?)', (job, capture, name, size, digest, state))
                row = (size, digest, state)
            db.execute("UPDATE photo_jobs SET state='running',error='' WHERE station=?", (station,))
            return {'offset': partial.stat().st_size if partial.exists() else 0, 'done': row[2] != 'pending'}
        if not row or row[2] != 'pending':
            raise ValueError('Begin the photo transfer first.')
        if action == 'chunk':
            try:
                data = base64.b64decode(request.get('data', ''), validate=True)
            except (ValueError, TypeError, binascii.Error):
                raise ValueError('Invalid photo chunk.') from None
            offset = request.get('offset')
            length = partial.stat().st_size if partial.exists() else 0
            if type(offset) is not int or offset != length or not 0 < len(data) <= CHUNK or length + len(data) > row[0]:
                raise ValueError('Invalid photo chunk offset or size.')
            fd = os.open(partial, os.O_WRONLY | os.O_CREAT | os.O_APPEND | os.O_NOFOLLOW, 0o660)
            with os.fdopen(fd, 'ab') as stream:
                stream.write(data)
                stream.flush()
                os.fsync(stream.fileno())
            return {'offset': length + len(data)}
        if action == 'finish':
            if not partial.exists() or partial.stat().st_size != row[0] or hashlib.sha256(partial.read_bytes()).hexdigest() != row[1]:
                partial.unlink(missing_ok=True)
                raise ValueError('Photo checksum did not match; retry collection.')
            with partial.open('rb') as stream:
                if stream.read(2) != b'\xff\xd8':
                    partial.unlink(missing_ok=True)
                    raise ValueError('JPEG required.')
            os.replace(partial, target)
            db.execute("UPDATE photo_files SET state='saved' WHERE job=? AND capture=? AND name=?", (job, capture, name))
            return {'done': True}
        raise ValueError('Unsupported photo transfer action.')
