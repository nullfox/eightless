"""The biometrics log files must stay bounded on the Pod's flash; run with unittest discover -s biometrics/tests."""

import logging
import os
from pathlib import Path
import sys
import tempfile
import unittest


sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import get_logger as logger_module


class LogFileTests(unittest.TestCase):
    def test_a_full_log_rolls_over_instead_of_growing(self):
        with tempfile.TemporaryDirectory() as folder:
            handler = logger_module._get_file_handler(folder + '/', 'calibrate-sensor')
            # A small limit stands in for the real 10MB; the rollover rule is the same.
            handler.maxBytes = 1000
            record = logging.LogRecord('calibrate-sensor', logging.INFO, __file__, 1, 'x' * 100, None, None)
            for _ in range(100):
                handler.emit(record)
            handler.close()
            sizes = {name: os.path.getsize(os.path.join(folder, 'logs', name))
                     for name in os.listdir(os.path.join(folder, 'logs'))}
        self.assertEqual(sorted(sizes), ['calibrate-sensor.log', 'calibrate-sensor.log.1'])
        self.assertTrue(all(size <= 1000 for size in sizes.values()), sizes)


if __name__ == '__main__':
    unittest.main()
