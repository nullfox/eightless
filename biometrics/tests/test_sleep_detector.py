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


def presence_df(side, segments):
    """One row per second. Each segment is (seconds, present, center_reading)."""
    start = datetime(2025, 1, 1, 2, 0, 0)
    occupied, center = [], []
    for seconds, present, center_reading in segments:
        occupied += [2 if present else 0] * seconds
        center += [center_reading] * seconds
    timestamps = [start + timedelta(seconds=second) for second in range(len(occupied))]
    return pd.DataFrame({
        'ts': timestamps,
        f'final_{side}_occupied': occupied,
        f'{side}_cen': center,
    }).set_index('ts')


# Readings from the left side on 2026-11-15: lying down about 3300, empty bed about 1330.
LYING = 3300.0
EMPTY = 1330.0
EMPTY_BELOW = 1287.0 + 500.0


class ExitCountingTests(unittest.TestCase):
    def exits(self, segments, empty_center_below=EMPTY_BELOW):
        df = presence_df('left', segments)
        records = sleep_detector.build_sleep_records(
            df, 'left', empty_center_below=empty_center_below
        )
        self.assertEqual(len(records), 1)
        return records[0]['times_exited_bed']

    def test_gap_with_empty_center_counts_as_exit(self):
        # Real 07:43 case: presence drops for 90 s and the center channel reads empty.
        self.assertEqual(self.exits([(4 * 3600, True, LYING), (90, False, EMPTY), (600, True, LYING)]), 1)

    def test_gap_with_occupied_center_is_not_an_exit(self):
        # Real 08:08 case: a 10 s piezo dropout while the center channel still reads lying down.
        self.assertEqual(self.exits([(4 * 3600, True, LYING), (10, False, LYING), (600, True, LYING)]), 0)

    def test_only_the_empty_gap_counts_when_mixed(self):
        segments = [
            (3600, True, LYING), (10, False, LYING),
            (3600, True, LYING), (90, False, EMPTY),
            (3600, True, LYING), (20, False, LYING),
            (600, True, LYING),
        ]
        self.assertEqual(self.exits(segments), 1)

    def test_without_a_threshold_every_gap_counts(self):
        # Formats whose scale is not verified keep the old behavior.
        segments = [(4 * 3600, True, LYING), (10, False, LYING), (600, True, LYING)]
        self.assertEqual(self.exits(segments, empty_center_below=None), 1)

    def test_missing_center_readings_are_ignored_or_leave_the_exit(self):
        some_missing = presence_df('left', [(3600, True, LYING), (10, False, LYING), (600, True, LYING)])
        some_missing.iloc[3600, some_missing.columns.get_loc('left_cen')] = float('nan')
        bridged = sleep_detector._bridge_gaps_without_empty_cap(some_missing, 'left', EMPTY_BELOW, 15)
        self.assertTrue((bridged.iloc[3600:3610] == 2).all())

        all_missing = presence_df('left', [(3600, True, LYING), (10, False, float('nan')), (600, True, LYING)])
        bridged = sleep_detector._bridge_gaps_without_empty_cap(all_missing, 'left', EMPTY_BELOW, 15)
        self.assertTrue((bridged.iloc[3600:3610] == 0).all())

    def test_gap_before_first_presence_is_not_filled(self):
        # A high reading with no one yet present must not invent presence (clothes on the bed).
        df = presence_df('left', [(600, False, LYING), (4 * 3600, True, LYING)])
        bridged = sleep_detector._bridge_gaps_without_empty_cap(df, 'left', EMPTY_BELOW, 15)
        self.assertTrue((bridged.iloc[:600] == 0).all())

    def test_gap_longer_than_merge_limit_is_not_filled(self):
        # A long gap still splits the night in two even though the center reads high.
        df = presence_df('left', [(3600, True, LYING), (20 * 60, False, LYING), (3600, True, LYING)])
        bridged = sleep_detector._bridge_gaps_without_empty_cap(df, 'left', EMPTY_BELOW, 15)
        self.assertTrue((bridged.iloc[3600:3600 + 20 * 60] == 0).all())


if __name__ == '__main__':
    unittest.main()
