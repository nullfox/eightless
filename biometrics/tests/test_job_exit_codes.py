"""The server records a Python job as healthy when it exits 0, so a job that fails must exit non-zero.

Runs each job script's __main__ block with its data loading replaced by a function that raises.
Run with python -m unittest discover -s biometrics/tests.
"""

import runpy
import sys
import types
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import Mock, patch

sleep_detection_path = Path(__file__).resolve().parents[1] / 'sleep_detection'
ARGUMENTS = ['--side=left', '--start_time=2026-12-03T10:00:00+00:00', '--end_time=2026-12-03T12:00:00+00:00']


def fail_loading(*args, **kwargs):
    raise ValueError('no data')


def stub_module(name, **attributes):
    module = types.ModuleType(name)
    module.__dict__.update(attributes)
    return module


def stub_modules(update_health):
    """The scripts' local imports, without the file logger, the server or pandas."""
    logger = Mock(env='prod')
    modules = {
        'get_logger': stub_module('get_logger', get_logger=lambda name=None: logger),
        'data_types': stub_module('data_types', Side=str),
        'load_raw_files': stub_module('load_raw_files', load_raw_files=fail_loading),
        'piezo_data': stub_module('piezo_data', load_piezo_df=fail_loading, detect_presence_piezo=fail_loading,
                                  identify_baseline_period=fail_loading),
        'cap_data': stub_module('cap_data', load_cap_df=fail_loading, create_cap_baseline_from_cap_df=fail_loading,
                                save_baseline=fail_loading),
        'sleep_detector': stub_module('sleep_detector', detect_sleep=fail_loading, detect_movement=fail_loading),
        'resource_usage': stub_module('resource_usage', get_memory_usage_unix=lambda: 1.0,
                                      get_available_memory_mb=lambda: 1000),
        'biometrics_helpers': stub_module('biometrics_helpers',
                                          validate_datetime_utc=lambda text: datetime.fromisoformat(text)),
        'service_health': stub_module('service_health', update_health=update_health,
                                      is_biometrics_enabled=lambda: True),
    }
    if 'numpy' not in sys.modules:
        try:
            import numpy  # noqa: F401  (analyze_sleep imports it at the top)
        except ImportError:
            modules['numpy'] = stub_module('numpy')
    return modules


class JobExitCodeTests(unittest.TestCase):
    def run_job(self, script):
        update_health = Mock()
        with patch.dict(sys.modules, stub_modules(update_health)), \
                patch.object(sys, 'argv', [script, *ARGUMENTS]), \
                patch('platform.system', return_value='Linux'):
            with self.assertRaises(SystemExit) as raised:
                runpy.run_path(str(sleep_detection_path / script), run_name='__main__')
        return raised.exception.code, update_health

    def test_a_failed_calibration_exits_non_zero(self):
        code, update_health = self.run_job('calibrate_sensor_thresholds.py')
        self.assertEqual(code, 1)
        update_health.assert_called_with('calibrateLeft', 'failed', "ValueError('no data')")

    def test_a_failed_sleep_analysis_exits_non_zero(self):
        code, update_health = self.run_job('analyze_sleep.py')
        self.assertEqual(code, 1)
        update_health.assert_called_with('analyzeSleepLeft', 'failed', "ValueError('no data')")


if __name__ == '__main__':
    unittest.main()
