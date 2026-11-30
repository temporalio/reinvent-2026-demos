"""Wallpaper installation uses local copies and argv paths, without changing this desktop."""
import importlib.util
from pathlib import Path
import struct
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('booth_wallpaper', ROOT/'scripts/setup/install_booth_wallpaper.py')
wallpaper = importlib.util.module_from_spec(spec)
spec.loader.exec_module(wallpaper)


class WallpaperTests(unittest.TestCase):
    def test_install_keeps_copies_and_passes_paths_as_arguments(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root/'source'
            source.mkdir()
            destination = root/"Booth's Pictures"
            for name in wallpaper.NAMES:
                (source/name).write_bytes(name.encode())
            commands = []
            def run(argv, **kwargs):
                commands.append((argv, kwargs))
            wallpaper.install(source, destination, runner=run)
            for name in wallpaper.NAMES:
                self.assertEqual((destination/name).read_bytes(), name.encode())
                self.assertEqual((destination/name).stat().st_mode & 0o777, 0o644)
            self.assertEqual(commands[0][0], ['/usr/bin/osascript','-l','JavaScript',str(wallpaper.SCRIPT),str(destination)])
            self.assertTrue(commands[0][1]['check'])
            # The installed files remain usable independently of their source files.
            (source/wallpaper.NAMES[0]).write_bytes(b'new version')
            self.assertNotEqual((destination/wallpaper.NAMES[0]).read_bytes(), b'new version')
            self.assertEqual(list(destination.glob('.temporal-wallpaper-*')), [])

    def test_missing_source_does_not_change_existing_wallpaper(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source, destination = root/'source', root/'destination'
            source.mkdir(); destination.mkdir()
            (destination/wallpaper.NAMES[0]).write_bytes(b'keep existing')
            with self.assertRaises(FileNotFoundError):
                wallpaper.install(source, destination, runner=lambda *args,**kwargs: self.fail('Called macOS'))
            self.assertEqual((destination/wallpaper.NAMES[0]).read_bytes(), b'keep existing')

    def test_dry_run_never_calls_macos(self):
        result = subprocess.run(['python3',str(ROOT/'scripts/setup/install_booth_wallpaper.py'),'--dry-run'],capture_output=True,text=True)
        self.assertEqual(result.returncode,0,result.stderr)
        self.assertIn('No files or desktop settings changed.',result.stdout)

    def test_wallpapers_are_4k_in_both_orientations(self):
        for name, size in zip(wallpaper.NAMES, ((3840,2160),(2160,3840))):
            data = (wallpaper.SOURCE/name).read_bytes()
            self.assertEqual(data[:8],b'\x89PNG\r\n\x1a\n')
            self.assertEqual(struct.unpack('>II',data[16:24]),size)
