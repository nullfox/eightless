"""Tests for reading server context over GET /api/internal/context; run with unittest discover -s biometrics/tests."""

from io import BytesIO
import json
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch
import urllib.error


biometrics_path = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(biometrics_path))

# Import the real modules without building file handlers or starting Sentry.
test_logger = Mock()
with patch.dict(sys.modules):
    import get_logger as logger_module
    with patch.object(logger_module, 'get_logger', return_value=test_logger):
        import service_health


CONTEXT = {
    'userId': 'user-123',
    'version': '2.0.0',
    'branch': 'rebuild',
    'hubVersion': 'hub-7',
    'coverVersion': 'cover-9',
    'timeZone': 'America/New_York',
    'biometricsEnabled': True,
    'sentryEnabled': False,
}
ERROR_TAGS = {
    'user_id': 'error',
    'branch': 'error',
    'version': 'error',
    'hubVersion': 'error',
    'coverVersion': 'error',
}


def context_response(context):
    return BytesIO(json.dumps(context).encode('utf-8'))


def unreachable(*args, **kwargs):
    raise urllib.error.URLError('Connection refused')


class ServerContextTests(unittest.TestCase):
    def setUp(self):
        # Spy on filesystem reads so tests can prove nothing under /persistent is touched.
        open_patch = patch('builtins.open', wraps=open)
        isfile_patch = patch('os.path.isfile', wraps=os.path.isfile)
        self.open_spy = open_patch.start()
        self.isfile_spy = isfile_patch.start()
        self.addCleanup(open_patch.stop)
        self.addCleanup(isfile_patch.stop)

    def assert_no_pod_files_read(self):
        touched = [str(call.args[0]) for call in self.open_spy.call_args_list + self.isfile_spy.call_args_list]
        self.assertEqual([path for path in touched if path.startswith(('/persistent', '/home/dac'))], [])

    def test_load_context_calls_loopback_endpoint(self):
        with patch('urllib.request.urlopen', return_value=context_response(CONTEXT)) as urlopen:
            self.assertEqual(logger_module.load_context(), CONTEXT)
        urlopen.assert_called_once_with('http://127.0.0.1:3000/api/internal/context', timeout=5)

    def test_context_success_maps_every_field(self):
        with patch('urllib.request.urlopen', side_effect=lambda *args, **kwargs: context_response(CONTEXT)):
            self.assertEqual(logger_module._load_sentry_tags(), {
                'user_id': 'user-123',
                'branch': 'rebuild',
                'version': '2.0.0',
                'hubVersion': 'hub-7',
                'coverVersion': 'cover-9',
            })
            self.assertIs(logger_module._is_sentry_enabled(), False)
            self.assertIs(service_health.is_biometrics_enabled(), True)
        self.assert_no_pod_files_read()

    def test_toggles_follow_context_values(self):
        flipped = dict(CONTEXT, sentryEnabled=True, biometricsEnabled=False)
        with patch('urllib.request.urlopen', side_effect=lambda *args, **kwargs: context_response(flipped)):
            self.assertIs(logger_module._is_sentry_enabled(), True)
            self.assertIs(service_health.is_biometrics_enabled(), False)

    def test_unreachable_server_enables_sentry(self):
        with patch('urllib.request.urlopen', side_effect=unreachable):
            self.assertIs(logger_module._is_sentry_enabled(), True)
        self.assert_no_pod_files_read()

    def test_unreachable_server_disables_biometrics(self):
        with patch('urllib.request.urlopen', side_effect=unreachable):
            self.assertIs(service_health.is_biometrics_enabled(), False)
        self.assert_no_pod_files_read()

    def test_unreachable_server_returns_error_tags(self):
        with patch('urllib.request.urlopen', side_effect=unreachable):
            self.assertEqual(logger_module._load_sentry_tags(), ERROR_TAGS)
        self.assert_no_pod_files_read()

    def test_no_dsn_skips_context_and_sentry(self):
        with patch.dict(os.environ, {}, clear=True), \
                patch('urllib.request.urlopen') as urlopen, \
                patch.object(logger_module.sentry_sdk, 'init') as sentry_init:
            logger_module._init_sentry()
        urlopen.assert_not_called()
        sentry_init.assert_not_called()

    def test_dsn_with_context_sets_tags(self):
        enabled = dict(CONTEXT, sentryEnabled=True)
        with patch.dict(os.environ, {'SENTRY_DSN': 'https://key@example.invalid/1'}), \
                patch('urllib.request.urlopen', side_effect=lambda *args, **kwargs: context_response(enabled)), \
                patch.object(logger_module.sentry_sdk, 'init') as sentry_init, \
                patch.object(logger_module.sentry_sdk, 'set_tags') as set_tags:
            logger_module._init_sentry()
        sentry_init.assert_called_once()
        set_tags.assert_called_once_with({
            'user_id': 'user-123',
            'branch': 'rebuild',
            'version': '2.0.0',
            'hubVersion': 'hub-7',
            'coverVersion': 'cover-9',
        })


if __name__ == '__main__':
    unittest.main()
