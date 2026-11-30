#!/usr/bin/env python3
"""Keep booth wallpaper files outside the checkout and apply them with macOS AppKit."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'apps/launchpad/public/wallpapers'
NAMES = ('temporal-space-landscape.png', 'temporal-space-portrait.png')
SCRIPT = Path(__file__).with_name('set-booth-wallpaper.js')


def install(source, destination, runner=subprocess.run):
    source, destination = Path(source), Path(destination)
    for name in NAMES:
        if not (source / name).is_file():
            raise FileNotFoundError('Missing booth wallpaper: ' + name)
    destination.mkdir(parents=True, exist_ok=True)
    for name in NAMES:
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(dir=destination, prefix='.temporal-wallpaper-', delete=False) as stream:
                temporary = Path(stream.name)
                with (source / name).open('rb') as image:
                    shutil.copyfileobj(image, stream)
                stream.flush()
                os.fsync(stream.fileno())
            temporary.chmod(0o644)
            temporary.replace(destination / name)
        finally:
            if temporary is not None and temporary.exists():
                temporary.unlink()
    runner(['/usr/bin/osascript', '-l', 'JavaScript', str(SCRIPT), str(destination)], check=True, timeout=20)
    return destination


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dry-run', action='store_true')
    args = parser.parse_args()
    destination = Path.home() / 'Pictures/Temporal Booth'
    if args.dry_run:
        print('Booth wallpapers: ' + str(destination) + '. No files or desktop settings changed.')
        return
    if sys.platform != 'darwin':
        raise SystemExit('Run this wallpaper installer on macOS.')
    install(SOURCE, destination)
    print('Temporal booth wallpapers saved in ' + str(destination))


if __name__ == '__main__':
    main()
