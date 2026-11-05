"""Tests for movement detection side effects; run with unittest discover -s biometrics/tests."""

from datetime import datetime, timedelta
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch

import pandas as pd


biometrics_path = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(biometrics_path))

# Import the real detector without starting services, logging to disk, Sentry, or opening the database.
test_logger = Mock(folder_path='/unused/')
with patch.dict(sys.modules, {
    'get_logger': Mock(get_logger=Mock(return_value=test_logger)),
    'service_health': Mock(),
    'db': Mock(),
}):
    from sleep_detection import sleep_detector


def capacitance_df(side, minutes=6):
    start = datetime(2025, 1, 1, 2, 0, 0)
    timestamps = [start + timedelta(seconds=second) for second in range(minutes * 60)]
    values = [float(second % 7) for second in range(minutes * 60)]
    return pd.DataFrame({
        'ts': timestamps,
        f'{side}_out': values,
        f'{side}_cen': values,
        f'{side}_in': values,
    }).set_index('ts')


class DetectMovementTests(unittest.TestCase):
    def test_writes_movement_to_db_only(self):
        with patch.object(sleep_detector, 'insert_movement_df') as insert_movement_df, \
                patch.object(pd.DataFrame, 'to_csv') as to_csv:
            sleep_detector.detect_movement('left', capacitance_df('left'))

        to_csv.assert_not_called()
        insert_movement_df.assert_called_once()
        movement_df = insert_movement_df.call_args.args[0]
        self.assertEqual(list(movement_df.columns), ['timestamp', 'total_movement', 'side'])
        self.assertEqual(len(movement_df), 3)


if __name__ == '__main__':
    unittest.main()
