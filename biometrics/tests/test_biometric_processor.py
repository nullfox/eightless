"""Presence detection from the piezo signal; run with unittest discover -s biometrics/tests."""

from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch

import numpy as np

biometrics_path = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(biometrics_path))
sys.path.insert(0, str(biometrics_path / 'stream'))

# Import the real processor without the signal-processing stack, the database or logging to disk.
heavy_modules = {
    name: Mock() for name in (
        'get_logger', 'heart.exceptions', 'vitals.run_data_types', 'vitals.cleaning',
        'heart.preprocessing', 'heart.filtering', 'heart.heartpy', 'db',
    )
}
with patch.dict(sys.modules, heavy_modules):
    import biometric_processor

QUIET = -109_000
SAMPLES_PER_SECOND = 500


def quiet_signal(seconds=3):
    rng = np.random.default_rng(0)
    return QUIET + rng.integers(-600, 600, seconds * SAMPLES_PER_SECOND)


def processor():
    # detect_presence only touches these fields, so skip the heavy constructor.
    instance = object.__new__(biometric_processor.BiometricProcessor)
    instance.present = False
    instance.present_for = 0
    instance.not_present_for = 0
    instance.no_presence_tolerance = 10
    instance.side = 'left'
    instance.reset = Mock()
    instance._update_presence_api = Mock()
    return instance


class PresenceDetectionTests(unittest.TestCase):
    def test_single_spike_sample_is_not_presence(self):
        signal = quiet_signal()
        signal[1] = 291_587  # the 03:25:44 spike on the left side
        instance = processor()
        instance.detect_presence(signal)
        self.assertFalse(instance.present)
        instance._update_presence_api.assert_not_called()

    def test_wide_swing_is_presence(self):
        signal = quiet_signal()
        signal[400:900] += 300_000
        instance = processor()
        instance.detect_presence(signal)
        self.assertTrue(instance.present)
        instance._update_presence_api.assert_called_once_with(True)

    def test_plain_range_would_have_flagged_the_spike(self):
        signal = quiet_signal()
        signal[1] = 291_587
        self.assertGreater(np.ptp(signal), biometric_processor.PRESENCE_RANGE_THRESHOLD)
        self.assertLess(
            biometric_processor.presence_signal_range(signal),
            biometric_processor.PRESENCE_RANGE_THRESHOLD,
        )


if __name__ == '__main__':
    unittest.main()
