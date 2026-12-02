#!/usr/bin/env python3
"""Exercise controller upload limits through real Nginx with a synthetic upstream."""
from concurrent.futures import ThreadPoolExecutor
from collections import Counter
import argparse
import json
from pathlib import Path
import subprocess
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, build_opener, ProxyHandler
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[2]
FIXTURE = '''from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
class Handler(BaseHTTPRequestHandler):
 def respond(self):
  self.rfile.read(int(self.headers.get('Content-Length','0')))
  self.send_response(200);self.send_header('Content-Length','11');self.end_headers();self.wfile.write(b'{"ok":true}')
 do_GET=respond
 do_POST=respond
 def log_message(self,*args):pass
ThreadingHTTPServer(('0.0.0.0',8090),Handler).serve_forever()
'''


def check(url, *, expect_shared=False):
    def request(path, data=b'{}', method='POST'):
        try:
            with build_opener(ProxyHandler({})).open(Request(url+path, data=None if method == 'GET' else data, method=method, headers={'Content-Type':'application/json'}), timeout=5) as response:
                return response.status
        except HTTPError as error:
            error.close()
            return error.code

    def upload(station):
        statuses = []
        for _ in range(20):
            statuses.append(request(f'/control-api/machines/{station}/photos'))
            time.sleep(.15)  # Same cadence as the native sender, all from one IP.
        return statuses

    with ThreadPoolExecutor(max_workers=4) as pool:
        statuses = [status for group in pool.map(upload, ('1','2','3','4')) for status in group]
    print('Four concurrent booth uploads:', dict(Counter(statuses)), flush=True)
    if expect_shared:
        assert 429 in statuses, 'Expected to reproduce the shared-IP rate-limit failure.'
        return
    assert statuses == [200] * 80, 'One booth upload starved another.'
    # A flood is still bounded, without using the other stations or poll budget.
    with ThreadPoolExecutor(max_workers=24) as pool:
        flood = list(pool.map(lambda _: request('/control-api/machines/1/photos'), range(64)))
    assert 429 in flood, 'The per-station upload limit is not enforced.'
    assert request('/control-api/machines/4/photos') == 200
    assert request('/control-api/machines/2') == 200
    assert request('/control-api/state', method='GET') == 200
    assert request('/control-api/machines/3/photos', data=b'x' * 300000) == 200
    assert request('/control-api/machines/2', data=b'x' * 20000) == 413
    assert request('/control-api/machines/operator') == 403
    assert request('/control-api/machines/3/photos', method='GET') == 403
    print('Independent limits, heartbeat capacity, body limits and LAN restrictions passed.', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--template', type=Path, default=ROOT/'scripts/local/controller.conf.template')
    parser.add_argument('--expect-shared', action='store_true', help='Reproduce the old shared-IP failure.')
    args = parser.parse_args()
    prefix = 'photo-rate-' + uuid4().hex[:10]
    network, upstream, gateway = prefix, prefix+'-upstream', prefix+'-gateway'
    containers = []
    def docker(*command):
        return subprocess.check_output(['docker', *command], text=True).strip()
    (ROOT/'tmp').mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='upload-limits-', dir=ROOT/'tmp') as temporary:
        config = Path(temporary)/'gateway.conf'
        config.write_text(args.template.read_text().replace('${DNS_RESOLVER}', '127.0.0.11').replace('${CONTROL_HUB_URL}', 'http://'+upstream+':8090'))
        try:
            docker('network','create',network)
            docker('run','-d','--name',upstream,'--network',network,'python:3.13-slim','python','-c',FIXTURE)
            containers.append(upstream)
            docker('run','-d','--name',gateway,'--network',network,'-p','127.0.0.1::8080','-v',str(config)+':/etc/nginx/conf.d/default.conf:ro','nginx:alpine')
            containers.append(gateway)
            url = 'http://' + docker('port',gateway,'8080/tcp').splitlines()[0]
            for attempt in range(40):
                try:
                    with build_opener(ProxyHandler({})).open(url+'/control-api/healthz', timeout=1) as response:
                        assert json.load(response) == {'ok':True}
                    break
                except (URLError, TimeoutError):
                    if attempt == 39:
                        raise
                    time.sleep(.2)
            check(url, expect_shared=args.expect_shared)
        finally:
            for name in reversed(containers):
                subprocess.run(['docker','rm','-f',name], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
            subprocess.run(['docker','network','rm',network], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)


if __name__ == '__main__':
    main()
