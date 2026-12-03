"""prune_raw_files.py against a temporary folder of raw files with set ages; run with unittest discover -s scripts/tests."""

import importlib.util
import os
from pathlib import Path
import tempfile
import unittest


scripts_path = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('prune_raw_files', scripts_path / 'prune_raw_files.py')
prune_raw_files = importlib.util.module_from_spec(spec)
spec.loader.exec_module(prune_raw_files)

NOW = 1_796_400_000
HOUR = 60 * 60


class PruneRawFilesTests(unittest.TestCase):
    def setUp(self):
        self.temporary_folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary_folder.cleanup)
        self.folder = Path(self.temporary_folder.name)

    def raw_file(self, name, hours_old):
        path = self.folder / name
        path.write_bytes(b'raw')
        os.utime(path, (NOW - hours_old * HOUR, NOW - hours_old * HOUR))
        return path

    def remaining(self):
        return sorted(path.name for path in self.folder.iterdir())

    def plenty_free(self, folder):
        return 0.9

    def test_deletes_files_older_than_two_days_and_keeps_the_rest(self):
        self.raw_file('00000001.RAW', 72)
        self.raw_file('00000002.RAW', 49)
        self.raw_file('00000003.RAW', 47)
        self.raw_file('00000004.RAW', 0)
        deleted = prune_raw_files.prune(self.folder, NOW, self.plenty_free)
        self.assertEqual([path.name for path in deleted], ['00000001.RAW', '00000002.RAW'])
        self.assertEqual(self.remaining(), ['00000003.RAW', '00000004.RAW'])

    def test_never_deletes_the_sequence_file_or_the_newest_file(self):
        self.raw_file('SEQNO.RAW', 500)
        self.raw_file('00000001.RAW', 100)
        deleted = prune_raw_files.prune(self.folder, NOW, lambda folder: 0.0)
        self.assertEqual(deleted, [])
        self.assertEqual(self.remaining(), ['00000001.RAW', 'SEQNO.RAW'])

    def test_below_the_free_space_floor_deletes_recent_files_oldest_first(self):
        for hour in range(5):
            self.raw_file(f'0000000{hour}.RAW', 5 - hour)
        # Each deleted file frees 10% of the partition, starting at 5% free.
        measure = lambda folder: 0.05 + 0.1 * (5 - len(list(folder.glob('*.RAW'))))
        deleted = prune_raw_files.prune(self.folder, NOW, measure)
        self.assertEqual([path.name for path in deleted], ['00000000.RAW', '00000001.RAW'])
        self.assertEqual(self.remaining(), ['00000002.RAW', '00000003.RAW', '00000004.RAW'])

    def test_leaves_other_files_alone(self):
        self.raw_file('frank.log', 100)
        self.raw_file('00000001.RAW', 100)
        self.raw_file('00000002.RAW', 0)
        prune_raw_files.prune(self.folder, NOW, self.plenty_free)
        self.assertEqual(self.remaining(), ['00000002.RAW', 'frank.log'])

    def test_a_dry_run_deletes_nothing(self):
        self.raw_file('00000001.RAW', 100)
        self.raw_file('00000002.RAW', 0)
        deleted = prune_raw_files.prune(self.folder, NOW, self.plenty_free, dry_run=True)
        self.assertEqual([path.name for path in deleted], ['00000001.RAW'])
        self.assertEqual(self.remaining(), ['00000001.RAW', '00000002.RAW'])


if __name__ == '__main__':
    unittest.main()
