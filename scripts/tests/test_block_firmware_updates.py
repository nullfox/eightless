"""block_firmware_updates.sh with systemctl and fw_printenv stubbed. Run with python3 -m unittest discover -s scripts/tests."""

import os
from pathlib import Path
import subprocess
import tempfile
import unittest


scripts_path = Path(__file__).resolve().parents[1]

# Answers is-enabled and is-active from $UNIT_STATES ("unit enabled-state active|inactive" per line),
# logs every other call and fails `mask` for $FAIL_MASK.
SYSTEMCTL_STUB = '''#!/bin/sh
case "$1" in
  is-enabled)
    state=$(awk -v unit="$2" '$1 == unit { print $2 }' "$UNIT_STATES")
    [ -n "$state" ] && echo "$state" && exit 0
    exit 1 ;;
  is-active)
    unit=$3
    [ "$(awk -v unit="$unit" '$1 == unit { print $3 }' "$UNIT_STATES")" = active ] ;;
  *)
    printf 'systemctl %s\\n' "$*" >> "$COMMAND_LOG"
    [ "$1" = mask ] && [ "$2" = "${FAIL_MASK:-}" ] && exit 1
    exit 0 ;;
esac
'''


class BlockFirmwareUpdatesTests(unittest.TestCase):
    def setUp(self):
        self.temporary_folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary_folder.cleanup)
        self.folder = Path(self.temporary_folder.name)
        self.commands = self.folder / 'commands'
        self.commands.mkdir()
        self.log = self.folder / 'commands.log'
        self.log.touch()
        self.states = self.folder / 'states'
        self.cmdline = self.folder / 'cmdline'
        self.cmdline.write_text('console=ttyS0 root=PARTLABEL=rootfs_a rootwait\n')
        self.uboot = self.folder / 'uboot'
        self.uboot.write_text('current_slot=a\nboot_a_success=1\nretry_boot_a=5\n')
        self.write_executable(self.commands / 'systemctl', SYSTEMCTL_STUB)
        self.write_executable(self.commands / 'fw_printenv',
                              '#!/bin/sh\nsed -n "s/^$2=//p" "$UBOOT_ENV" | grep . || exit 1\n')
        self.script = self.write_executable(
            self.folder / 'block_firmware_updates.sh',
            (scripts_path / 'block_firmware_updates.sh').read_text().replace('/proc/cmdline', str(self.cmdline)))

    def write_executable(self, path, source):
        path.write_text(source)
        path.chmod(0o755)
        return path

    def run_script(self, *arguments, states='', **environment):
        self.states.write_text(states)
        return subprocess.run(['sh', str(self.script), *arguments], text=True, capture_output=True,
                              env=dict(os.environ, PATH=str(self.commands) + ':' + os.environ['PATH'],
                                       COMMAND_LOG=str(self.log), UNIT_STATES=str(self.states),
                                       UBOOT_ENV=str(self.uboot), **environment))

    def calls(self):
        return self.log.read_text().splitlines()

    def test_masks_each_installed_unit_socket_first_and_skips_missing_ones(self):
        result = self.run_script(states='swupdate.service static inactive\n'
                                        'swupdate.socket enabled active\n'
                                        'defibrillator.service enabled active\n')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.calls(), [
            'systemctl disable --now swupdate.socket', 'systemctl mask swupdate.socket',
            'systemctl disable --now swupdate.service', 'systemctl mask swupdate.service',
            'systemctl disable --now defibrillator.service', 'systemctl mask defibrillator.service',
        ])

    def test_stops_a_masked_unit_that_is_still_running_and_leaves_stopped_ones(self):
        result = self.run_script(states='swupdate.service masked active\n'
                                        'vector.service masked inactive\n')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.calls(), ['systemctl stop swupdate.service'])

    def test_a_unit_that_cannot_be_masked_fails_the_script(self):
        result = self.run_script(states='swupdate.socket enabled active\n', FAIL_MASK='swupdate.socket')
        self.assertNotEqual(result.returncode, 0)

    def test_never_touches_the_hardware_services(self):
        self.run_script(states='frank.service enabled active\ncapybara.service enabled active\n')
        self.assertEqual(self.calls(), [])

    def test_status_reports_each_unit_and_a_confirmed_slot(self):
        result = self.run_script('status', states='swupdate.socket masked inactive\n'
                                                  'defibrillator.service enabled active\n')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertRegex(result.stdout, r'swupdate.socket +masked\n')
        self.assertRegex(result.stdout, r'defibrillator.service +NOT masked \(enabled\), running\n')
        self.assertRegex(result.stdout, r'telegraf.service +not installed\n')
        self.assertIn('Boot slot: rootfs_a (current_slot=a boot_a_success=1 retry_boot_a=5)', result.stdout)
        self.assertNotIn('WARNING', result.stdout)
        self.assertEqual(self.calls(), [])

    def test_status_warns_about_an_unconfirmed_slot_without_writing_the_boot_environment(self):
        self.uboot.write_text('current_slot=a\nboot_a_success=0\nretry_boot_a=3\n')
        result = self.run_script('status')
        self.assertIn('switches to the stock slot after 3 more boot(s)', result.stdout)
        self.assertIn('fw_setenv boot_a_success 1 && fw_setenv retry_boot_a 5', result.stdout)
        self.assertFalse((self.commands / 'fw_setenv').exists())

    def test_status_warns_when_u_boot_will_boot_the_other_slot(self):
        self.uboot.write_text('current_slot=b\nboot_a_success=1\nretry_boot_a=5\n')
        result = self.run_script('status')
        self.assertIn('U-Boot boots rootfs_b next', result.stdout)

    def test_an_unknown_argument_fails(self):
        result = self.run_script('allow')
        self.assertEqual(result.returncode, 1)
        self.assertEqual(self.calls(), [])


if __name__ == '__main__':
    unittest.main()
