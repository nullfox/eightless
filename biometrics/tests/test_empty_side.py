"""The stream's empty-bed check; run with unittest discover -s biometrics/tests."""

from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch

import numpy as np

biometrics_path = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(biometrics_path))
sys.path.insert(0, str(biometrics_path / 'stream'))

# Import the real check and stream processor without the signal-processing stack, the database,
# baseline files or logging to disk.
heavy_modules = {
    name: Mock() for name in (
        'get_logger', 'heart.exceptions', 'vitals.run_data_types', 'vitals.cleaning',
        'heart.preprocessing', 'heart.filtering', 'heart.heartpy', 'db', 'cap_data',
    )
}
with patch.dict(sys.modules, heavy_modules):
    import empty_side
    import stream_processor

EPOCH = 1_796_953_089
EMPTY_CENTER = 1400
OCCUPIED_CENTER = 4000


def baseline(side):
    return {f'{side}_cen': {'mean': EMPTY_CENTER, 'std': 5.0}}


def reading(left=EMPTY_CENTER, right=EMPTY_CENTER, ts=EPOCH, status='good'):
    return {
        'type': 'capSense',
        'ts': ts,
        'left': {'out': 1095, 'cen': left, 'in': 1365, 'status': status},
        'right': {'out': 979, 'cen': right, 'in': 1608, 'status': status},
    }


class EmptySideCheckTests(unittest.TestCase):
    def setUp(self):
        self.load_baseline = Mock(side_effect=baseline)
        self.clock = Mock(return_value=100.0)
        for target, name, value in (
            (empty_side, 'load_baseline', self.load_baseline),
            (empty_side.time, 'monotonic', self.clock),
        ):
            patcher = patch.object(target, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        self.check = empty_side.EmptySideCheck('left')

    def test_a_reading_near_the_baseline_is_empty(self):
        self.assertTrue(self.check.is_empty(reading(left=EMPTY_CENTER + 40), EPOCH))

    def test_the_margin_decides(self):
        self.assertTrue(self.check.is_empty(reading(left=EMPTY_CENTER + 499), EPOCH))
        self.assertFalse(self.check.is_empty(reading(left=EMPTY_CENTER + 500), EPOCH))

    def test_only_its_own_side_counts(self):
        self.assertTrue(self.check.is_empty(reading(right=OCCUPIED_CENTER), EPOCH))
        self.assertFalse(self.check.is_empty(reading(left=OCCUPIED_CENTER), EPOCH))

    def test_uncertain_readings_are_never_called_empty(self):
        missing_side = reading()
        del missing_side['left']
        missing_center = reading()
        del missing_center['left']['cen']
        for name, capacitance in (
            ('no reading', None),
            ('old reading', reading(ts=EPOCH - 11)),
            ('bad status', reading(status='bad')),
            ('no center value', reading(left=None)),
            ('no center channel', missing_center),
            ('no side', missing_side),
            ('side is not a map', {**reading(), 'left': 1975}),
        ):
            with self.subTest(name):
                self.assertFalse(self.check.is_empty(capacitance, EPOCH))

    def test_no_usable_baseline_turns_the_check_off(self):
        for error in (FileNotFoundError('not calibrated'), ValueError('Pod 5 format')):
            with self.subTest(error=error):
                self.load_baseline.side_effect = error
                self.assertFalse(empty_side.EmptySideCheck('left').is_empty(reading(), EPOCH))

    def test_a_new_calibration_is_picked_up(self):
        self.load_baseline.side_effect = FileNotFoundError('not calibrated')
        self.assertFalse(self.check.is_empty(reading(), EPOCH))
        self.load_baseline.side_effect = baseline
        self.clock.return_value += empty_side.BASELINE_RELOAD_SECONDS - 1
        self.assertFalse(self.check.is_empty(reading(), EPOCH))
        self.clock.return_value += 1
        self.assertTrue(self.check.is_empty(reading(), EPOCH))
        self.assertEqual(self.load_baseline.call_count, 2)


class StreamPresenceTests(unittest.TestCase):
    """One sleeper on the right whose movement reaches the left sensor."""

    def setUp(self):
        patcher = patch.object(empty_side, 'load_baseline', side_effect=baseline)
        patcher.start()
        self.addCleanup(patcher.stop)

    def present_sides(self, capacitance):
        swing = np.tile([0, 300_000], 250)
        record = {'type': 'piezo-dual', 'ts': EPOCH, 'left1': swing, 'right1': swing}
        if capacitance is not None:
            record['cap_sense'] = capacitance
        with patch.object(stream_processor.BiometricProcessor, '_update_presence_api'), \
                patch.object(stream_processor.BiometricProcessor, 'calculate_heart_rate') as heart_rate:
            processor = stream_processor.StreamProcessor(record)
            for _ in range(8):
                processor.process_piezo_record(record)
        self.heart_rate_calls = heart_rate.call_count
        return processor.left_processor.present, processor.right_processor.present

    def test_the_empty_side_is_not_present_and_gets_no_vitals(self):
        self.assertEqual(self.present_sides(reading(right=OCCUPIED_CENTER)), (False, True))
        one_side = self.heart_rate_calls
        self.assertGreater(one_side, 0)
        self.assertEqual(
            self.present_sides(reading(left=OCCUPIED_CENTER, right=OCCUPIED_CENTER)), (True, True)
        )
        self.assertEqual(self.heart_rate_calls, 2 * one_side)

    def test_without_capacitance_presence_is_piezo_only(self):
        self.assertEqual(self.present_sides(None), (True, True))


if __name__ == '__main__':
    unittest.main()
