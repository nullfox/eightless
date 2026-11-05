"""fs_token.sh against a stub curl on PATH. Run with python3 -m unittest discover -s scripts/tests."""

import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


scripts_path = Path(__file__).resolve().parents[1]
token = 'sekret-"quoted"\\token'
# Records its arguments and the body it reads from stdin, then answers like curl -w '%{http_code}'.
curl_stub = r'''
import json, os, sys
body = sys.stdin.read()
json.dump({'arguments': sys.argv[1:], 'body': body}, open(os.environ['CURL_RECORD'], 'w'))
sys.stdout.write(os.environ.get('CURL_STATUS', '204'))
sys.exit(int(os.environ.get('CURL_EXIT', '0')))
'''


class TokenScriptTests(unittest.TestCase):
    def setUp(self):
        self.temporary_folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary_folder.cleanup)
        self.folder = Path(self.temporary_folder.name)
        commands = self.folder / 'commands'
        commands.mkdir()
        curl = commands / 'curl'
        curl.write_text('#!%s\n%s' % (sys.executable, curl_stub))
        curl.chmod(0o755)
        (commands / 'python3').symlink_to(sys.executable)
        self.record = self.folder / 'curl.json'
        self.environment = dict(os.environ, PATH=str(commands) + ':' + os.environ['PATH'],
                                CURL_RECORD=str(self.record))

    def run_script(self, *arguments, **environment):
        return subprocess.run(['sh', str(scripts_path / 'fs_token.sh'), *arguments], capture_output=True,
                              text=True, env=dict(self.environment, **environment))

    def request(self):
        return json.loads(self.record.read_text())

    def test_set_posts_the_token_as_json_on_stdin_and_never_prints_it(self):
        result = self.run_script('set', token)
        self.assertEqual(result.returncode, 0, result.stderr)
        request = self.request()
        self.assertEqual(json.loads(request['body']), {'token': token})
        arguments = request['arguments']
        self.assertEqual(arguments[-1], 'http://127.0.0.1:3000/api/internal/token')
        self.assertEqual(arguments[arguments.index('-X') + 1], 'POST')
        self.assertIn('Content-Type: application/json', arguments)
        self.assertEqual(arguments[arguments.index('--data-binary') + 1], '@-')
        self.assertNotIn('sekret', ' '.join(arguments))
        self.assertNotIn('sekret', result.stdout + result.stderr)

    def test_clear_posts_a_null_token(self):
        result = self.run_script('clear')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(self.request()['body']), {'token': None})

    def test_any_status_but_204_fails_without_printing_the_token(self):
        result = self.run_script('set', token, CURL_STATUS='403')
        self.assertEqual(result.returncode, 1)
        self.assertIn('HTTP 403', result.stderr)
        self.assertNotIn('sekret', result.stdout + result.stderr)

    def test_unreachable_server_fails(self):
        result = self.run_script('clear', CURL_STATUS='000', CURL_EXIT='7')
        self.assertEqual(result.returncode, 1)
        self.assertIn('Could not reach the server', result.stderr)

    def test_bad_arguments_send_nothing(self):
        for arguments in ([], ['set'], ['set', ''], ['set', 'one', 'two'], ['clear', 'extra'], ['rotate']):
            result = self.run_script(*arguments)
            self.assertEqual(result.returncode, 2, arguments)
        self.assertFalse(self.record.exists())


if __name__ == '__main__':
    unittest.main()
