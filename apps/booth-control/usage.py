"""Permanent, idempotent demo-open receipts and laptop CSV reports. No attendee data."""
from contextlib import closing
import csv
import io
import os
from pathlib import Path
import re
import sqlite3
import threading
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

USAGE_TIMEZONE = "America/Los_Angeles"


class Usage:
    def __init__(self, directory):
        self.directory = Path(directory)
        self.directory.mkdir(parents=True, exist_ok=True)
        self.filename = str(self.directory / 'demo-usage.sqlite3')
        self.lock = threading.RLock()
        self.export_pending = True
        with closing(sqlite3.connect(self.filename)) as db:
            db.execute('CREATE TABLE IF NOT EXISTS opens (station TEXT NOT NULL, id TEXT NOT NULL, demo TEXT NOT NULL, opened_at TEXT NOT NULL, received_at TEXT NOT NULL, PRIMARY KEY(station,id))')
            db.commit()

    def record(self, station, events, now):
        from server import DEMO_IDS
        if not isinstance(events, list) or len(events) > 10:
            raise ValueError('Invalid usage batch')
        rows = []
        for event in events:
            if not isinstance(event, dict) or set(event) != {'id', 'demo', 'opened_at'}:
                raise ValueError('Invalid usage event')
            if not isinstance(event['id'], str) or not re.fullmatch('[a-f0-9]{32}', event['id']) or not isinstance(event['demo'], str) or event['demo'] not in DEMO_IDS:
                raise ValueError('Invalid usage identity')
            opened = event['opened_at']
            if not isinstance(opened, str) or not re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z', opened):
                raise ValueError('Invalid usage timestamp')
            datetime.fromisoformat(opened.replace('Z', '+00:00'))
            rows.append((station, event['id'], event['demo'], opened, datetime.fromtimestamp(now, timezone.utc).isoformat()))
        with self.lock, closing(sqlite3.connect(self.filename)) as db:
            with db:
                for row in rows:
                    old = db.execute('SELECT demo,opened_at FROM opens WHERE station=? AND id=?', row[:2]).fetchone()
                    if old and old != row[2:4]:
                        raise ValueError('Usage receipt conflicts with an existing receipt')
                    if not old:
                        self.export_pending = True
                    db.execute('INSERT OR IGNORE INTO opens VALUES (?,?,?,?,?)', row)
            # Retry failed exports on the next poll, including empty polls.
            if self.export_pending or not (self.directory / 'demo-usage.csv').exists() or not (self.directory / 'demo-opens.csv').exists() or not (self.directory / 'demo-usage-daily.csv').exists():
                self._write('demo-usage.csv', self.csv(db, summary=True))
                self._write('demo-opens.csv', self.csv(db, summary=False))
                self._write('demo-usage-daily.csv', self.daily_csv(db))
                self.export_pending = False
        return [event['id'] for event in events]

    def _write(self, name, contents):
        target = self.directory / name
        temporary = self.directory / (name + '.tmp')
        with temporary.open('w', newline='') as stream:
            stream.write(contents)
            stream.flush()
            os.fsync(stream.fileno())
        temporary.replace(target)

    def daily_counts(self, db):
        counts = {}
        zone = ZoneInfo(USAGE_TIMEZONE)
        for demo, station, opened in db.execute('SELECT demo,station,opened_at FROM opens'):
            day = datetime.fromisoformat(opened.replace('Z', '+00:00')).astimezone(zone).date().isoformat()
            key = (day, demo, station)
            counts[key] = counts.get(key, 0) + 1
        return [{'date': day, 'demo': demo, 'station': station, 'opens': count}
                for (day, demo, station), count in sorted(counts.items())]

    def daily_csv(self, db=None):
        if db is None:
            with self.lock, closing(sqlite3.connect(self.filename)) as connection:
                return self.daily_csv(connection)
        counts = self.daily_counts(db)
        grouped = {}
        for row in counts:
            values = grouped.setdefault((row['date'], row['demo']), [0, 0, 0, 0])
            values[int(row['station'])-1] += row['opens']
        stream = io.StringIO(newline='')
        writer = csv.writer(stream)
        writer.writerow(['date', 'timezone', 'demo', 'total', 'station_1', 'station_2', 'station_3', 'station_4'])
        for (day, demo), values in sorted(grouped.items()):
            writer.writerow([day, USAGE_TIMEZONE, demo, sum(values), *values])
        return stream.getvalue()

    def report(self):
        with self.lock, closing(sqlite3.connect(self.filename)) as db:
            rows = db.execute('SELECT demo,station,COUNT(*) FROM opens GROUP BY demo,station ORDER BY demo,station').fetchall()
            first, last = db.execute('SELECT MIN(opened_at),MAX(opened_at) FROM opens').fetchone()
            daily = self.daily_counts(db)
        return {'counts': [{'demo': demo, 'station': station, 'opens': count} for demo, station, count in rows],
                'total': sum(row[2] for row in rows), 'first_open': first, 'last_open': last,
                'timezone': USAGE_TIMEZONE, 'daily_counts': daily}

    def csv(self, db=None, *, summary=True):
        if db is None:
            with self.lock, closing(sqlite3.connect(self.filename)) as connection:
                return self.csv(connection, summary=summary)
        stream = io.StringIO(newline='')
        writer = csv.writer(stream)
        if summary:
            from server import DEMO_IDS
            writer.writerow(['demo', 'total', 'station_1', 'station_2', 'station_3', 'station_4'])
            counts = {(demo, station): count for demo, station, count in db.execute('SELECT demo,station,COUNT(*) FROM opens GROUP BY demo,station')}
            for demo in sorted(DEMO_IDS):
                values = [counts.get((demo, str(station)), 0) for station in range(1, 5)]
                writer.writerow([demo, sum(values), *values])
        else:
            writer.writerow(['station', 'receipt_id', 'demo', 'opened_at_utc', 'received_at_utc'])
            writer.writerows(db.execute('SELECT station,id,demo,opened_at,received_at FROM opens ORDER BY opened_at,station,id'))
        return stream.getvalue()
