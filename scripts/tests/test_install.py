"""install.sh's health gate and update.sh's restore, with stub commands. Run with python3 -m unittest discover -s scripts/tests."""

import os
from pathlib import Path
import subprocess
import tempfile
import unittest


scripts_path = Path(__file__).resolve().parents[1]


class InstallHealthTests(unittest.TestCase):
    def setUp(self):
        self.temporary_folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary_folder.cleanup)
        self.folder = Path(self.temporary_folder.name)
        self.commands = self.folder / 'commands'
        self.commands.mkdir()
        self.log = self.folder / 'commands.log'
        self.log.touch()
        self.environment = dict(os.environ, PATH=str(self.commands) + ':' + os.environ['PATH'],
                                COMMAND_LOG=str(self.log), CURL_COUNT=str(self.folder / 'curl-count'))
        # Answers /api/health with failure until call number $HEALTHY_AFTER (never, when unset).
        self.write_executable(self.commands / 'curl', '''#!/bin/sh
count=$(($(cat "$CURL_COUNT" 2>/dev/null || echo 0) + 1))
echo "$count" > "$CURL_COUNT"
printf 'curl %s\\n' "$*" >> "$COMMAND_LOG"
[ -n "${HEALTHY_AFTER:-}" ] && [ "$count" -ge "$HEALTHY_AFTER" ]
''')
        for name in ('systemctl', 'journalctl', 'sleep'):
            self.write_executable(self.commands / name,
                                  '#!/bin/sh\nprintf "%s %s\\n" "' + name + '" "$*" >> "$COMMAND_LOG"\n')

    def write_executable(self, path, source):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(source)
        path.chmod(0o755)
        return path

    def health_gate(self):
        # Run only the installer's health gate; the rest needs a Pod.
        installer = (scripts_path / 'install.sh').read_text()
        gate = installer.split('# Wait for the server to report healthy', 1)[1].split('# Finish', 1)[0]
        return 'set -euo pipefail\nDEST=/persistent/free-sleep-data/free-sleep-copy.db\n# Wait' + gate

    def run_gate(self, **environment):
        return subprocess.run(['bash'], input=self.health_gate(), text=True, capture_output=True,
                              env=dict(self.environment, **environment))

    def test_install_succeeds_once_health_answers_200(self):
        result = self.run_gate(HEALTHY_AFTER='3')
        self.assertEqual(result.returncode, 0, result.stderr)
        calls = self.log.read_text().splitlines()
        self.assertEqual([call for call in calls if call.startswith('curl')],
                         ['curl -fs --max-time 5 -o /dev/null http://127.0.0.1:3000/api/health'] * 3)
        self.assertNotIn('systemctl', self.log.read_text())

    def test_install_fails_and_stops_the_new_server_when_never_healthy(self):
        result = self.run_gate()
        self.assertEqual(result.returncode, 1)
        calls = self.log.read_text().splitlines()
        self.assertEqual(calls.count('sleep 2'), 44)
        self.assertIn('systemctl stop free-sleep free-sleep-stream', calls)
        self.assertIn('did not report healthy within 90 seconds', result.stdout)


class InstallSourceTests(unittest.TestCase):
    """The download step: from GitHub, or from INSTALL_ZIP for a private repository."""

    def setUp(self):
        self.temporary_folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary_folder.cleanup)
        self.folder = Path(self.temporary_folder.name)
        self.commands = self.folder / 'commands'
        self.commands.mkdir()
        self.work = self.folder / 'work'
        self.work.mkdir()
        self.log = self.folder / 'commands.log'
        self.log.touch()
        curl = self.commands / 'curl'
        curl.write_text('#!/bin/sh\nprintf "curl %s\\n" "$*" >> "$COMMAND_LOG"\nexit 1\n')
        curl.chmod(0o755)
        self.zip = self.folder / 'eightless.zip'
        source = self.folder / 'source' / 'eightless-main'
        source.mkdir(parents=True)
        (source / 'README.md').write_text('eightless')
        subprocess.run(['zip', '-q', '-r', str(self.zip), 'eightless-main'], cwd=source.parent,
                       check=True)

    def run_download(self, **environment):
        installer = (scripts_path / 'install.sh').read_text()
        step = installer.split('# Download the repository', 1)[1].split('\n', 1)[1]
        step = step.split('# Clean up existing', 1)[0]
        preamble = 'set -euo pipefail\nREPO_URL=https://example.invalid/main.zip\nZIP_FILE=free-sleep.zip\n'
        return subprocess.run(['bash'], input=preamble + step, text=True, capture_output=True,
                              cwd=self.work,
                              env=dict(os.environ, PATH=str(self.commands) + ':' + os.environ['PATH'],
                                       COMMAND_LOG=str(self.log), **environment))

    def test_install_zip_unpacks_the_local_copy_without_downloading(self):
        result = self.run_download(INSTALL_ZIP=str(self.zip))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual((self.work / 'eightless-main' / 'README.md').read_text(), 'eightless')
        self.assertEqual(self.log.read_text(), '')
        self.assertTrue(self.zip.exists())

    def test_a_missing_install_zip_fails_before_anything_else(self):
        result = self.run_download(INSTALL_ZIP=str(self.folder / 'missing.zip'))
        self.assertEqual(result.returncode, 1)
        self.assertIn('does not exist', result.stderr)
        self.assertEqual(self.log.read_text(), '')

    def test_without_install_zip_it_downloads_from_github(self):
        result = self.run_download()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('curl -L -o free-sleep.zip https://example.invalid/main.zip', self.log.read_text())



class InstallReplaceTests(unittest.TestCase):
    """The step that swaps the unpacked copy in for the installed one."""

    def setUp(self):
        self.temporary_folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary_folder.cleanup)
        self.folder = Path(self.temporary_folder.name)
        self.installed = self.folder / 'free-sleep'
        (self.installed / 'server' / 'dist').mkdir(parents=True)
        (self.installed / 'server' / 'dist' / 'server.mjs').write_text('old')

    def run_replace(self):
        installer = (scripts_path / 'install.sh').read_text()
        step = installer.split('# Clean up existing directory', 1)[1].split('\n', 1)[1]
        step = step.split('\nchown', 1)[0]
        preamble = f'set -euo pipefail\nEXTRACTED_DIR=eightless-main\nREPO_DIR={self.installed}\n'
        return subprocess.run(['bash'], input=preamble + step, text=True, capture_output=True,
                              cwd=self.folder)

    def test_an_archive_with_another_folder_name_keeps_the_installed_copy(self):
        (self.folder / 'eightless-feature').mkdir()
        result = self.run_replace()
        self.assertEqual(result.returncode, 1)
        self.assertIn('keeping the installed copy', result.stderr)
        self.assertEqual((self.installed / 'server' / 'dist' / 'server.mjs').read_text(), 'old')

    def test_a_complete_copy_replaces_the_installed_one(self):
        unpacked = self.folder / 'eightless-main' / 'server' / 'dist'
        unpacked.mkdir(parents=True)
        (unpacked / 'server.mjs').write_text('new')
        result = self.run_replace()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual((self.installed / 'server' / 'dist' / 'server.mjs').read_text(), 'new')
        self.assertFalse((self.folder / 'eightless-main').exists())


class ServerDependencyTests(unittest.TestCase):
    """The installer's npm ci, with sudo replaced by a stub that records the command."""

    def test_npm_ci_runs_no_dependency_scripts(self):
        # The Pod's Python lacks modules node-gyp needs, so a dependency's build script fails there.
        with tempfile.TemporaryDirectory() as folder:
            commands = Path(folder)
            log = commands / 'sudo.log'
            sudo = commands / 'sudo'
            sudo.write_text('#!/bin/sh\nprintf "%s\\n" "$@" > "$SUDO_LOG"\n')
            sudo.chmod(0o755)
            installer = (scripts_path / 'install.sh').read_text()
            function = 'install_server_dependencies() {' + installer.split(
                'install_server_dependencies() {', 1)[1].split('\n}\n', 1)[0] + '\n}\n'
            script = 'USERNAME=dac\nREPO_DIR=/home/dac/free-sleep\n' + function + 'install_server_dependencies\n'
            result = subprocess.run(['bash'], input=script, text=True, capture_output=True,
                                    env=dict(os.environ, PATH=folder + ':' + os.environ['PATH'],
                                             SUDO_LOG=str(log)))
            self.assertEqual(result.returncode, 0, result.stderr)
            command = log.read_text().splitlines()[-1]
            self.assertIn('npm ci --omit=dev --ignore-scripts --workspace @free-sleep/server', command)


class DacSocketPathTests(unittest.TestCase):
    """The step that records frank's dac.sock path, with the Pod's folders under a temporary root."""

    def setUp(self):
        self.temporary_folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary_folder.cleanup)
        self.root = Path(self.temporary_folder.name)
        self.saved_path = self.root / 'persistent/free-sleep-data/dac_sock_path.txt'
        self.frank_script = self.root / 'opt/eight/bin/frank.sh'
        self.frank_unit = self.root / 'lib/systemd/system/frank.service'
        for file in (self.frank_script, self.frank_unit):
            file.parent.mkdir(parents=True)

    def run_step(self):
        installer = (scripts_path / 'install.sh').read_text()
        step = installer.split('# Setup /persistent/free-sleep-data', 1)[1].split('\n', 1)[1]
        step = step.split('# DO NOT REMOVE', 1)[0]
        for prefix in ('/persistent/', '/opt/', '/lib/'):
            step = step.replace(prefix, str(self.root) + prefix)
        result = subprocess.run(['bash'], input='set -euo pipefail\n' + step, text=True, capture_output=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        return result

    def test_makes_sensor_baselines_from_older_calibrations_readable(self):
        # Older calibrations ran as root and wrote them 0600; sleep analysis reads them as dac.
        baseline = self.root / 'persistent/free-sleep-data/left_cap_baseline.json'
        baseline.parent.mkdir(parents=True)
        baseline.write_text('{}')
        baseline.chmod(0o600)
        self.run_step()
        self.assertEqual(baseline.stat().st_mode & 0o777, 0o644)

    def test_reads_the_path_from_frank_sh(self):
        self.frank_script.write_text('export DAC_SOCKET=/from/script/dac.sock ./frank\n')
        self.frank_unit.write_text('Environment=DAC_SOCKET=/from/unit/dac.sock\n')
        self.run_step()
        self.assertEqual(self.saved_path.read_text(), '/from/script/dac.sock\n')

    def test_reads_the_systemd_unit_when_frank_sh_is_missing(self):
        self.frank_unit.write_text('[Service]\nEnvironment=DAC_SOCKET=/persistent/deviceinfo/dac.sock\n')
        self.run_step()
        self.assertEqual(self.saved_path.read_text(), '/persistent/deviceinfo/dac.sock\n')

    def test_reads_the_systemd_unit_when_frank_sh_has_no_path(self):
        self.frank_script.write_text('./frank\n')
        self.frank_unit.write_text('Environment="DAC_SOCKET=/from/unit/dac.sock"\n')
        self.run_step()
        self.assertEqual(self.saved_path.read_text(), '/from/unit/dac.sock\n')

    def test_writes_nothing_and_continues_when_neither_has_a_path(self):
        result = self.run_step()
        self.assertFalse(self.saved_path.exists())
        self.assertIn('frank.service not found or not readable', result.stdout)

    def test_keeps_a_path_saved_by_an_earlier_install(self):
        self.saved_path.parent.mkdir(parents=True)
        self.saved_path.write_text('/earlier/dac.sock\n')
        self.frank_unit.write_text('Environment=DAC_SOCKET=/from/unit/dac.sock\n')
        self.run_step()
        self.assertEqual(self.saved_path.read_text(), '/earlier/dac.sock\n')


class UpdateRestoreTests(unittest.TestCase):
    """update.sh with /home/dac moved to a temporary folder and the installer download stubbed."""

    def setUp(self):
        self.temporary_folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary_folder.cleanup)
        self.folder = Path(self.temporary_folder.name)
        self.home = self.folder / 'home'
        self.release = self.home / 'free-sleep'
        self.commands = self.folder / 'commands'
        self.log = self.folder / 'commands.log'
        self.log.touch()
        for name in ('block_firmware_updates', 'unblock_internet_access', 'block_internet_access'):
            self.write_executable(self.release / f'scripts/{name}.sh',
                                  '#!/bin/sh\necho "%s $(cat %s/release)" >> "$COMMAND_LOG"\n' % (name, self.release))
        (self.release / 'release').write_text('old')
        self.write_executable(self.commands / 'systemctl', '#!/bin/sh\nprintf "systemctl %s\\n" "$*" >> "$COMMAND_LOG"\n'
                              '[ "$1" = is-active ] && exit 1\nexit 0\n')
        # The downloaded installer: puts a new release in place, then exits with $INSTALL_EXIT.
        self.write_executable(self.commands / 'curl', '''#!/bin/sh
cat <<EOF
mkdir -p %(release)s && cp -r %(backup)s/scripts %(release)s/ && echo new > %(release)s/release
exit ${INSTALL_EXIT}
EOF
''' % {'release': self.release, 'backup': self.home / 'free-sleep-backup'})
        self.update_script = self.write_executable(self.folder / 'update.sh', (scripts_path / 'update.sh').read_text()
                                                   .replace('/home/dac/', str(self.home) + '/')
                                                   .replace('/persistent/', str(self.folder / 'persistent') + '/'))

    def write_executable(self, path, source):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(source)
        path.chmod(0o755)
        return path

    def run_update(self, install_exit):
        return subprocess.run(['bash', str(self.update_script)], text=True, capture_output=True,
                              env=dict(os.environ, PATH=str(self.commands) + ':' + os.environ['PATH'],
                                       COMMAND_LOG=str(self.log), INSTALL_EXIT=str(install_exit)))

    def test_failed_install_restores_the_previous_release_and_fails(self):
        result = self.run_update(install_exit=1)
        self.assertEqual(result.returncode, 1)
        self.assertEqual((self.release / 'release').read_text().strip(), 'old')
        self.assertFalse((self.home / 'free-sleep-backup').exists())
        calls = self.log.read_text().splitlines()
        self.assertIn('systemctl start free-sleep', calls)
        self.assertEqual(calls[-1], 'block_internet_access old')

    def test_successful_install_keeps_the_new_release(self):
        result = self.run_update(install_exit=0)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual((self.release / 'release').read_text().strip(), 'new')
        self.assertFalse((self.home / 'free-sleep-backup').exists())
        self.assertEqual(self.log.read_text().splitlines()[-1], 'block_internet_access new')

    def test_a_failure_after_opening_internet_blocks_it_again(self):
        # A file where the backup folder goes makes `mv` fail just after the unblock.
        (self.home / 'free-sleep-backup').write_text('in the way')
        result = self.run_update(install_exit=0)
        self.assertNotEqual(result.returncode, 0)
        calls = self.log.read_text().splitlines()
        self.assertIn('unblock_internet_access old', calls)
        self.assertGreater(calls.index('block_internet_access old'), calls.index('unblock_internet_access old'))
        self.assertGreater(calls.index('systemctl enable free-sleep'), calls.index('systemctl disable free-sleep'))

    def test_masks_the_firmware_updater_before_disabling_the_server_and_opening_internet(self):
        self.run_update(install_exit=0)
        calls = self.log.read_text().splitlines()
        self.assertLess(calls.index('block_firmware_updates old'), calls.index('systemctl disable free-sleep'))
        self.assertLess(calls.index('block_firmware_updates old'), calls.index('unblock_internet_access old'))


if __name__ == '__main__':
    unittest.main()


class PruneRawFilesTimerTests(unittest.TestCase):
    """The installer step that sets up the hourly raw file pruner, with the Pod's folders under a temporary root."""

    def test_the_root_service_runs_a_root_owned_copy_hourly(self):
        with tempfile.TemporaryDirectory() as temporary_folder:
            root = Path(temporary_folder)
            repository = root / 'home/dac/free-sleep'
            (repository / 'scripts').mkdir(parents=True)
            (repository / 'scripts/prune_raw_files.py').write_text('# pruner')
            (root / 'persistent/free-sleep-maintenance').mkdir(parents=True)
            (root / 'etc/systemd/system').mkdir(parents=True)
            commands = root / 'commands'
            commands.mkdir()
            log = root / 'commands.log'
            for name in ('systemctl', 'chown'):
                stub = commands / name
                stub.write_text('#!/bin/sh\nprintf "%s %s\\n" "' + name + '" "$*" >> "$COMMAND_LOG"\n')
                stub.chmod(0o755)

            installer = (scripts_path / 'install.sh').read_text()
            step = '#' + installer.split('# Delete old raw sensor files hourly', 1)[1].split('# Biometrics enablement', 1)[0]
            step = step.replace('/etc/systemd/system/', str(root / 'etc/systemd/system') + '/')
            script = (f'set -euo pipefail\nREPO_DIR={repository}\n'
                      f'MAINTENANCE_DIR={root}/persistent/free-sleep-maintenance\n' + step)
            result = subprocess.run(['bash'], input=script, text=True, capture_output=True,
                                    env=dict(os.environ, PATH=f'{commands}:{os.environ["PATH"]}', COMMAND_LOG=str(log)))
            self.assertEqual(result.returncode, 0, result.stderr)

            copy = root / 'persistent/free-sleep-maintenance/prune_raw_files.py'
            self.assertEqual(copy.read_text(), '# pruner')
            service = (root / 'etc/systemd/system/free-sleep-prune-raw.service').read_text()
            self.assertIn(f'ExecStart=/usr/bin/python3 {copy}\n', service)
            self.assertIn('OnUnitActiveSec=1h', (root / 'etc/systemd/system/free-sleep-prune-raw.timer').read_text())
            calls = log.read_text().splitlines()
            self.assertIn(f'chown root:root {copy}', calls)
            self.assertEqual(calls[-1], 'systemctl enable --now free-sleep-prune-raw.timer')
