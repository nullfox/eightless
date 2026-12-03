"""migrate_to_sleepypod.sh against a fake Pod tree and stub commands. Run with python3 -m unittest discover -s scripts/tests."""

import os
from pathlib import Path
import subprocess
import tarfile
import tempfile
import unittest


scripts_path = Path(__file__).resolve().parents[1]

# Writes sleepypod's installer to the path after -o and answers github.com unless GITHUB_DOWN is set.
CURL_STUB = '''printf 'curl %s\\n' "$*" >> "$COMMAND_LOG"
case "$*" in
  *scripts/install*)
    while [ $# -gt 0 ]; do
      [ "$1" = -o ] && output=$2
      shift
    done
    printf '%s\\n' "$INSTALLER_BODY" > "$output" ;;
  *github.com*) [ -z "${GITHUB_DOWN:-}" ] ;;
esac
'''

# Also records whether the backup already existed when it started.
INSTALLER_THAT_SUCCEEDS = '''#!/bin/bash
echo "installer $*" >> "$COMMAND_LOG"
ls "$MIGRATE_ROOT"/persistent/eightless-backup-*.tar.gz > /dev/null 2>&1 && echo "backup existed" >> "$COMMAND_LOG"
true'''
INSTALLER_THAT_FAILS = INSTALLER_THAT_SUCCEEDS + '\nexit 1'
INSTALLER_THAT_REMOVES_EIGHTLESS_THEN_FAILS = (INSTALLER_THAT_SUCCEEDS
                                               + '\nrm -rf "$MIGRATE_ROOT/home/dac/free-sleep"\nexit 1')


class MigrateTests(unittest.TestCase):
    def setUp(self):
        temporary_folder = tempfile.TemporaryDirectory()
        self.addCleanup(temporary_folder.cleanup)
        folder = Path(temporary_folder.name)
        self.root = folder / 'pod'
        self.log = folder / 'commands.log'
        self.log.touch()

        # An eightless install: its two scripts, its data, and what the installer would not remove.
        self.write_script(self.root / 'home/dac/free-sleep/scripts/unblock_internet_access.sh', 'echo unblock >> "$COMMAND_LOG"')
        self.write_script(self.root / 'home/dac/free-sleep/scripts/block_internet_access.sh', 'echo block >> "$COMMAND_LOG"')
        self.write(self.root / 'persistent/free-sleep-data/lowdb/settingsDB.json', '{}')
        self.write(self.root / 'etc/systemd/system/free-sleep-firewall.service', '')
        self.write(self.root / 'etc/systemd/system/free-sleep-update.service.d/sqlite-maintenance.conf', '')
        self.write(self.root / 'persistent/free-sleep-maintenance/update_service.sh', '')
        self.write(self.root / 'etc/systemd/system/free-sleep-prune-raw.service', '')
        self.write(self.root / 'etc/systemd/system/free-sleep-prune-raw.timer', '')
        self.write(self.root / 'home/dac/venv/bin/python', '')
        self.write(self.root / 'home/root/.profile', "export KEEP=1\nalias fs-debug='x'\nalias fs-token='y'\n")
        self.write(self.root / 'usr/lib/libstdc++.so.6', 'GLIBCXX_3.4.20 GLIBCXX_3.4.28')
        (self.root / 'tmp').mkdir()

        commands = folder / 'commands'
        for name in ('systemctl', 'sha256sum'):
            self.write_script(commands / name, 'printf "%s %s\\n" "' + name + '" "$*" >> "$COMMAND_LOG"')
        self.write_script(commands / 'curl', CURL_STUB)
        self.environment = dict(os.environ, PATH=str(commands) + ':' + os.environ['PATH'],
                                MIGRATE_ROOT=str(self.root), COMMAND_LOG=str(self.log),
                                INSTALLER_BODY=INSTALLER_THAT_SUCCEEDS)

    def write(self, path, body=''):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(body)

    def write_script(self, path, body):
        self.write(path, '#!/bin/sh\n' + body + '\n')
        path.chmod(0o755)

    def migrate(self, answers='migrate\n\n', arguments=('--no-ssh',), **environment):
        return subprocess.run(['bash', str(scripts_path / 'migrate_to_sleepypod.sh'), *arguments], input=answers,
                              text=True, capture_output=True, env=dict(self.environment, **environment))

    def calls(self):
        return self.log.read_text().splitlines()

    def backups(self):
        return list((self.root / 'persistent').glob('eightless-backup-*.tar.gz'))

    def test_backs_up_before_the_installer_and_cleans_up_after_it(self):
        result = self.migrate()
        self.assertEqual(result.returncode, 0, result.stderr)

        calls = self.calls()
        self.assertLess(calls.index('systemctl stop free-sleep-stream'), calls.index('unblock'))
        self.assertLess(calls.index('unblock'), calls.index('installer --purge-free-sleep --no-ssh'))
        self.assertIn('backup existed', calls)

        [backup] = self.backups()
        with tarfile.open(backup) as archive:
            self.assertIn('free-sleep-data/lowdb/settingsDB.json', archive.getnames())

        self.assertFalse((self.root / 'etc/systemd/system/free-sleep-firewall.service').exists())
        self.assertFalse((self.root / 'etc/systemd/system/free-sleep-update.service.d').exists())
        self.assertFalse((self.root / 'persistent/free-sleep-maintenance').exists())
        self.assertIn('systemctl disable --now free-sleep-prune-raw.timer', calls)
        self.assertFalse((self.root / 'etc/systemd/system/free-sleep-prune-raw.timer').exists())
        self.assertFalse((self.root / 'etc/systemd/system/free-sleep-prune-raw.service').exists())
        self.assertEqual((self.root / 'home/root/.profile').read_text(), 'export KEEP=1\n')

    def test_leaves_the_old_venv_when_sleepypod_has_no_venv_yet(self):
        result = self.migrate()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue((self.root / 'home/dac/venv').exists())

    def test_removes_the_old_venv_once_sleepypod_has_its_own(self):
        self.write(self.root / 'opt/sleepypod/modules/calibrator/.venv/bin/python', '')
        result = self.migrate()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertFalse((self.root / 'home/dac/venv').exists())

    def test_changes_nothing_when_not_confirmed(self):
        result = self.migrate(answers='no\n')
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn('systemctl stop free-sleep-stream', self.calls())
        self.assertEqual(self.backups(), [])

    def test_puts_eightless_back_when_github_is_unreachable(self):
        result = self.migrate(GITHUB_DOWN='1')
        self.assertNotEqual(result.returncode, 0)
        calls = self.calls()
        self.assertIn('systemctl start free-sleep', calls)
        self.assertIn('systemctl start free-sleep-stream', calls)
        self.assertEqual(calls.count('block'), 1)
        self.assertFalse(any(call.startswith('installer') for call in calls))
        self.assertEqual(len(self.backups()), 1)

    def test_puts_eightless_back_when_the_installer_fails_before_removing_it(self):
        result = self.migrate(INSTALLER_BODY=INSTALLER_THAT_FAILS)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('systemctl start free-sleep', self.calls())
        self.assertTrue((self.root / 'etc/systemd/system/free-sleep-firewall.service').exists())

    def test_leaves_it_removed_when_the_installer_fails_after_removing_it(self):
        result = self.migrate(INSTALLER_BODY=INSTALLER_THAT_REMOVES_EIGHTLESS_THEN_FAILS)
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn('systemctl start free-sleep', self.calls())
        self.assertIn('The backup is', result.stderr)

    def test_warns_when_libstdcxx_is_too_old_for_sleepypods_sqlite(self):
        (self.root / 'usr/lib/libstdc++.so.6').write_text('GLIBCXX_3.4.19')
        result = self.migrate()
        self.assertIn('WARNING: libstdc++ provides GLIBCXX_3.4.19', result.stdout)


if __name__ == '__main__':
    unittest.main()
