"""Row inserts into the server's SQLite tables; run with unittest discover -s biometrics/tests."""

from pathlib import Path
import sys
import tempfile
import types
import unittest
from unittest.mock import Mock, patch

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

# db.py opens <logger.folder_path>free-sleep.db when it is imported, so point it at a temporary folder.
data_folder = tempfile.TemporaryDirectory()
fake_get_logger = types.ModuleType('get_logger')
fake_get_logger.get_logger = lambda name=None: Mock(folder_path=f'{data_folder.name}/')
with patch.dict(sys.modules, {'get_logger': fake_get_logger}):
    import db

# The same unique indexes the server's migrations create.
db.conn.executescript("""
    CREATE TABLE movement (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp INTEGER NOT NULL,
        side TEXT NOT NULL,
        total_movement INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX movement_side_timestamp_key ON movement (side, timestamp);
    CREATE TABLE vitals (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        side TEXT NOT NULL,
        timestamp INTEGER NOT NULL,
        heart_rate REAL,
        hrv REAL,
        breathing_rate REAL
    );
    CREATE UNIQUE INDEX vitals_side_timestamp_key ON vitals (side, timestamp);
""")


def movement_frame(minutes, side='left'):
    # The shape sleep_detector hands over: resampled timestamps, float maxima and the side.
    return pd.DataFrame({
        'timestamp': pd.to_datetime([f'2026-12-03 03:{minute:02d}:00' for minute in minutes]),
        'total_movement': [float(minute) for minute in minutes],
        'side': side,
    })


class MovementInsertTests(unittest.TestCase):
    def setUp(self):
        db.conn.execute('DELETE FROM movement')

    def test_an_overlapping_batch_keeps_its_new_rows(self):
        db.insert_movement_df(movement_frame([0, 2]))
        db.insert_movement_df(movement_frame([2, 4]))
        rows = db.conn.execute('SELECT timestamp, total_movement FROM movement ORDER BY timestamp').fetchall()
        start = int(pd.Timestamp('2026-12-03 03:00:00').timestamp())
        self.assertEqual(rows, [(start, 0), (start + 120, 2), (start + 240, 4)])


class VitalsInsertTests(unittest.TestCase):
    def setUp(self):
        db.conn.execute('DELETE FROM vitals')

    def test_missing_hrv_and_breathing_are_stored_as_null(self):
        db.insert_vitals({'side': 'left', 'timestamp': 1000, 'heart_rate': 58.7, 'hrv': None, 'breathing_rate': None})
        row = db.conn.execute('SELECT heart_rate, hrv, breathing_rate FROM vitals').fetchone()
        self.assertEqual(row, (58, None, None))

    def test_measured_values_are_floored(self):
        db.insert_vitals({'side': 'left', 'timestamp': 1000, 'heart_rate': 58.7, 'hrv': 41.9, 'breathing_rate': 14.2})
        row = db.conn.execute('SELECT heart_rate, hrv, breathing_rate FROM vitals').fetchone()
        self.assertEqual(row, (58, 41, 14))


if __name__ == '__main__':
    unittest.main()
