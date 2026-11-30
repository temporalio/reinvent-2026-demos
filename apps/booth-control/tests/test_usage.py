"""Exercise receipt deduplication, signed station attribution and local exports."""
import csv
import io
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from usage import Usage
import test_machines
import test_server

EVENT = {'id': 'a' * 32, 'demo': 'photo-booth', 'opened_at': '2026-11-30T15:00:00.000Z'}


class UsageTests(unittest.TestCase):
    def test_retries_restart_and_stations_preserve_exact_totals_and_csv(self):
        with tempfile.TemporaryDirectory() as directory:
            usage = Usage(directory)
            usage.record('1', [EVENT], 1800000000)
            usage = Usage(directory)
            usage.record('1', [EVENT], 1800000000)
            usage.record('4', [EVENT], 1800000000)
            report = usage.report()
            self.assertEqual(report['total'], 2)
            rows = list(csv.DictReader(io.StringIO((Path(directory) / 'demo-usage.csv').read_text())))
            photo = next(row for row in rows if row['demo'] == 'photo-booth')
            self.assertEqual([photo[k] for k in ('total','station_1','station_2','station_3','station_4')], ['2','1','0','0','1'])
            self.assertEqual(len(list(csv.DictReader(io.StringIO((Path(directory) / 'demo-opens.csv').read_text())))), 2)
            with self.assertRaises(ValueError):
                usage.record('1', [{**EVENT, 'demo':'loan'}], 1800000000)
            self.assertEqual(usage.report()['total'], 2)

    def test_export_failure_retries_without_duplicate_count(self):
        with tempfile.TemporaryDirectory() as directory:
            usage = Usage(directory)
            with patch.object(usage, '_write', side_effect=OSError('disk full')):
                with self.assertRaises(OSError):
                    usage.record('2', [EVENT], 1800000000)
            usage.record('2', [EVENT], 1800000000)
            self.assertEqual(usage.report()['total'], 1)
            self.assertTrue((Path(directory) / 'demo-usage.csv').exists())

    def test_invalid_batch_is_atomic(self):
        with tempfile.TemporaryDirectory() as directory:
            usage = Usage(directory)
            for event in ({**EVENT,'demo':'unknown'}, {**EVENT,'opened_at':'bad'}, {**EVENT,'station':'2'}):
                with self.assertRaises(ValueError):
                    usage.record('1', [EVENT,event], 1800000000)
            self.assertEqual(usage.report()['total'], 0)


class SignedUsageTests(unittest.TestCase):
    setUp = test_machines.MachineTests.setUp
    request = test_machines.MachineTests.request
    def test_signed_station_is_authoritative_and_delivery_deduplicates(self):
        self.assertEqual(self.request('3', {'usage':[EVENT]})['usage_ack'], [EVENT['id']])
        self.assertEqual(self.request('3', {'usage':[EVENT]})['usage_ack'], [EVENT['id']])
        self.assertEqual(self.service.usage.report()['counts'], [{'demo':'photo-booth','station':'3','opens':1}])


class UsageHttpTests(unittest.TestCase):
    setUp = test_server.ControlHttpTests.setUp
    start_server = test_server.ControlHttpTests.start_server
    stop_server = test_server.ControlHttpTests.stop_server
    make_store = test_server.ControlHttpTests.make_store
    request = test_server.ControlHttpTests.request
    login = test_server.ControlHttpTests.login
    def test_report_and_csv_require_local_authenticated_staff(self):
        from machines import Machines
        self.server.machines = Machines(Path(self.temp.name) / 'machines')
        self.server.machines.usage.record('4', [EVENT], self.clock())
        self.assertEqual(self.request('GET','/control-api/usage')[0],401)
        cookie=self.login()
        self.assertEqual(self.request('GET','/control-api/usage',cookie=cookie)[1]['total'],1)
        self.assertEqual(self.request('GET','/control-api/usage',cookie=cookie,headers={'X-Booth-Read-Only':'1'})[0],401)
        import http.client
        connection=http.client.HTTPConnection('127.0.0.1',self.port)
        connection.request('GET','/control-api/usage.csv',headers={'Cookie':cookie})
        response=connection.getresponse()
        self.assertEqual(response.status,200)
        self.assertIn('photo-booth,1,0,0,0,1',response.read().decode())
        connection.close()
