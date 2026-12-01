# /// script
# requires-python = ">=3.9"
# dependencies = ["qrcode==8.2"]
# ///
"""Regenerate offline source QR assets: uv run scripts/generate-demo-source-qrs.py."""
import json
from pathlib import Path
import re
from urllib.parse import urlsplit

import qrcode
from qrcode.image.svg import SvgPathFillImage

root = Path(__file__).resolve().parents[1]
assets = root / 'apps/launchpad/public/booth/source-qr'
assets.mkdir(parents=True, exist_ok=True)
sources = json.loads((root / 'apps/launchpad/src/demoSources.json').read_text())
for demo, source in sources.items():
    url = urlsplit(source['url'])
    if not re.fullmatch('[a-z0-9-]+', demo) or url.scheme != 'https' or url.netloc != 'github.com' or url.query or url.fragment:
        raise ValueError('Only fixed public GitHub source links are supported')
    qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, border=4)
    qr.add_data(source['url'])
    qr.make(fit=True)
    qr.make_image(image_factory=SvgPathFillImage).save(assets / (demo + '.svg'))
