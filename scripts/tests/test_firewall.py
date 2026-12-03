"""Firewall scripts off-device: ruleset generation, and block/unblock/--test/--confirm against stub binaries.

Run with python3 -m unittest discover -s scripts/tests.
"""

import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
import unittest

import firewall_stubs


scripts_path = Path(__file__).resolve().parents[1]
generator = scripts_path / 'firewall/generate_ruleset.sh'
# The addresses the old block_internet_access.sh allowed, which the data file must keep.
old_sentry_addresses = ['35.186.247.156', '34.120.195.249', '34.36.122.224',
                        '34.36.87.148', '34.120.62.213', '130.211.36.74']
local_ipv4 = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '169.254.0.0/16']
local_ipv6 = ['fe80::/10', 'fc00::/7']
# Only these system tools are on PATH, so nothing reaches a real nft, iptables or systemctl.
system_tools = ['sh', 'cat', 'sleep', 'rm', 'mv', 'mkdir', 'date', 'dirname', 'grep', 'nohup']


def generate(ruleset_format, **environment):
    return subprocess.run(['sh', str(generator), ruleset_format], capture_output=True, text=True,
                          env={'PATH': os.environ['PATH'], **environment})


class RulesetGenerationTests(unittest.TestCase):
    def generated(self, ruleset_format, **environment):
        result = generate(ruleset_format, **environment)
        self.assertEqual(result.returncode, 0, result.stderr)
        return result.stdout

    def test_generating_twice_gives_identical_text(self):
        for ruleset_format in ('nft', 'iptables', 'ip6tables'):
            self.assertEqual(self.generated(ruleset_format), self.generated(ruleset_format), ruleset_format)

    def test_every_local_range_is_allowed_in_both_directions(self):
        nft = self.generated('nft')
        ipv4 = self.generated('iptables')
        ipv6 = self.generated('ip6tables')
        for address_range in local_ipv4:
            self.assertIn('ip saddr %s accept' % address_range, nft)
            self.assertIn('ip daddr %s accept' % address_range, nft)
            self.assertIn('-A FREESLEEP_IN -s %s -j ACCEPT' % address_range, ipv4)
            self.assertIn('-A FREESLEEP_OUT -d %s -j ACCEPT' % address_range, ipv4)
        for address_range in local_ipv6:
            self.assertIn('ip6 saddr %s accept' % address_range, nft)
            self.assertIn('ip6 daddr %s accept' % address_range, nft)
            self.assertIn('-A FREESLEEP_IN -s %s -j ACCEPT' % address_range, ipv6)
            self.assertIn('-A FREESLEEP_OUT -d %s -j ACCEPT' % address_range, ipv6)

    def test_loopback_established_and_ntp_are_allowed_and_the_rest_dropped(self):
        for ruleset_format in ('iptables', 'ip6tables'):
            rules = self.generated(ruleset_format).splitlines()
            for rule in ('-A FREESLEEP_IN -i lo -j ACCEPT', '-A FREESLEEP_OUT -o lo -j ACCEPT',
                         '-A FREESLEEP_IN -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT',
                         '-A FREESLEEP_OUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT',
                         '-A FREESLEEP_IN -p udp --sport 123 -j ACCEPT',
                         '-A FREESLEEP_OUT -p udp --dport 123 -j ACCEPT'):
                self.assertIn(rule, rules, ruleset_format)
            self.assertEqual(rules[-3:], ['-A FREESLEEP_IN -j DROP', '-A FREESLEEP_OUT -j DROP', 'COMMIT'])
        nft = self.generated('nft')
        for rule in ('iifname "lo" accept', 'oifname "lo" accept', 'ct state established,related accept',
                     'udp sport 123 accept', 'udp dport 123 accept'):
            self.assertIn(rule, nft)
        self.assertEqual(nft.count('policy drop;'), 2)

    def test_nft_file_replaces_the_table_instead_of_adding_to_it(self):
        lines = [line for line in self.generated('nft').splitlines() if not line.startswith('#')]
        self.assertEqual(lines[:3], ['table inet free_sleep', 'delete table inet free_sleep',
                                     'table inet free_sleep {'])

    def test_sentry_addresses_are_allowed_unless_allow_sentry_is_false(self):
        for environment in ({}, {'ALLOW_SENTRY': 'true'}, {'ALLOW_SENTRY': ''}):
            nft = self.generated('nft', **environment)
            ipv4 = self.generated('iptables', **environment)
            for address in old_sentry_addresses:
                self.assertIn('ip daddr %s accept' % address, nft)
                self.assertIn('-A FREESLEEP_OUT -d %s -j ACCEPT' % address, ipv4)
        nft = self.generated('nft', ALLOW_SENTRY='false')
        ipv4 = self.generated('iptables', ALLOW_SENTRY='false')
        for address in old_sentry_addresses:
            self.assertNotIn(address, nft)
            self.assertNotIn(address, ipv4)

    def test_sentry_list_keeps_the_old_addresses_and_has_the_current_ones(self):
        lines = (scripts_path / 'firewall/sentry_ips.txt').read_text().splitlines()
        self.assertEqual([line for line in lines if line and not line.startswith('#')],
                         old_sentry_addresses + ['34.160.81.0', '34.102.210.18', '34.96.102.34'])

    def test_malformed_sentry_line_fails_instead_of_generating(self):
        with tempfile.TemporaryDirectory() as directory:
            copy = Path(directory) / 'firewall'
            shutil.copytree(scripts_path / 'firewall', copy)
            (copy / 'sentry_ips.txt').write_text('35.186.247.156\n-j ACCEPT\n')
            for ruleset_format in ('nft', 'iptables'):
                result = subprocess.run(['sh', str(copy / 'generate_ruleset.sh'), ruleset_format],
                                        capture_output=True, text=True)
                self.assertNotEqual(result.returncode, 0, ruleset_format)
                self.assertIn('Invalid line', result.stderr)

    def test_unknown_format_is_rejected(self):
        self.assertEqual(generate('pf').returncode, 2)


class FirewallScriptTests(unittest.TestCase):
    """Runs copies of the scripts with /etc, /run and /persistent moved under a temporary root."""

    def setUp(self):
        self.temporary_folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary_folder.cleanup)
        self.folder = Path(self.temporary_folder.name)
        self.root = self.folder / 'root'
        for directory in ('persistent/free-sleep-data/logs', 'run', 'etc/systemd/system'):
            (self.root / directory).mkdir(parents=True)
        self.scripts = self.folder / 'scripts'
        for relative in ('block_internet_access.sh', 'unblock_internet_access.sh', 'firewall/common.sh',
                         'firewall/generate_ruleset.sh', 'firewall/revert_after.sh', 'firewall/sentry_ips.txt'):
            target = self.scripts / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(self.rebase((scripts_path / relative).read_text()))
        self.tools = self.folder / 'tools'
        self.tools.mkdir()
        for tool in system_tools:
            (self.tools / tool).symlink_to(shutil.which(tool))
        self.state = self.folder / 'state'
        self.state.mkdir()
        self.log = self.folder / 'calls.log'
        self.log.touch()
        self.write_stub('systemctl', firewall_stubs.SYSTEMCTL)
        self.marker = self.root / 'run/free-sleep-firewall-test'
        self.saved_nft = self.root / 'persistent/free-sleep-data/firewall.nft'
        self.unit = self.root / 'etc/systemd/system/free-sleep-firewall.service'
        self.revert_log = self.root / 'persistent/free-sleep-data/logs/firewall.log'

    def rebase(self, source):
        for prefix in ('/etc/', '/run/', '/persistent/'):
            source = source.replace(prefix, str(self.root) + prefix)
        return source

    def write_stub(self, name, source):
        stub = self.tools / name
        stub.write_text('#!%s\n%s' % (sys.executable, source))
        stub.chmod(0o755)

    def use_nft(self):
        self.write_stub('nft', firewall_stubs.NFT)

    def use_iptables(self, existing_rules=()):
        for name in ('iptables', 'ip6tables', 'iptables-restore', 'ip6tables-restore',
                     'iptables-save', 'ip6tables-save'):
            self.write_stub(name, firewall_stubs.IPTABLES)
        for family in ('iptables', 'ip6tables'):
            chains = {'INPUT': list(existing_rules), 'FORWARD': [], 'OUTPUT': []}
            (self.state / (family + '.json')).write_text(json.dumps(chains))

    def run_script(self, name, *arguments, **environment):
        return subprocess.run(['sh', str(self.scripts / name), *arguments], capture_output=True, text=True,
                              env={'PATH': str(self.tools), 'FIREWALL_STUB_STATE': str(self.state),
                                   'FIREWALL_STUB_LOG': str(self.log), **environment})

    def block(self, *arguments, **environment):
        result = self.run_script('block_internet_access.sh', *arguments, **environment)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        return result

    def unblock(self):
        result = self.run_script('unblock_internet_access.sh')
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def nft_ruleset(self):
        table = self.state / 'nft.table'
        return table.read_text() if table.exists() else ''

    def iptables_save(self):
        return {family: subprocess.run([str(self.tools / (family + '-save'))], capture_output=True, text=True,
                                       env={'FIREWALL_STUB_STATE': str(self.state),
                                            'FIREWALL_STUB_LOG': str(self.log)}).stdout
                for family in ('iptables', 'ip6tables')}

    def wait_for_revert(self, timeout=20):
        """Waits until the timer's unblock has finished, which it logs last."""
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if self.revert_log.exists() and 'Unblocked internet access!' in self.revert_log.read_text():
                return
            time.sleep(0.2)
        self.fail('the --test timer did not revert the rules')

    def test_nft_block_twice_loads_one_table_and_saves_it_for_boot(self):
        self.use_nft()
        self.block()
        first = self.nft_ruleset()
        self.block()
        self.assertEqual(self.nft_ruleset(), first)
        self.assertEqual(first.count('table inet free_sleep {'), 1)
        self.assertEqual(self.saved_nft.read_text(), generate('nft').stdout)
        self.assertIn('ExecStart=%s -f %s' % (self.tools / 'nft', self.saved_nft), self.unit.read_text())
        self.assertIn('systemctl enable free-sleep-firewall.service', self.log.read_text())

    def test_time_servers_are_ip_addresses_so_sync_works_without_dns(self):
        self.use_nft()
        drop_in = self.root / 'etc/systemd/timesyncd.conf.d/local.conf'
        drop_in.parent.mkdir(parents=True)
        drop_in.write_text('[Time]\nNTP=hostname.example.com\n')
        self.block()
        for config in (self.root / 'etc/systemd/timesyncd.conf', drop_in):
            servers = [line.split('=', 1)[1] for line in config.read_text().splitlines()
                       if line.startswith(('NTP=', 'FallbackNTP='))]
            self.assertEqual(len(servers), 2, config)
            for address in ' '.join(servers).split():
                self.assertRegex(address, r'^\d+\.\d+\.\d+\.\d+$')
        self.assertIn('systemctl restart systemd-timesyncd', self.log.read_text())

    def test_nft_unblock_removes_the_table_and_can_run_twice(self):
        self.use_nft()
        self.block()
        self.unblock()
        self.unblock()
        self.assertEqual(self.nft_ruleset(), '')
        self.assertEqual(self.log.read_text().count('nft delete table inet free_sleep'), 1)

    def test_nft_test_run_reverts_by_itself_without_saving(self):
        self.use_nft()
        self.block('--test', '3')
        self.assertIn('table inet free_sleep {', self.nft_ruleset())
        self.assertTrue(self.marker.exists())
        self.assertFalse(self.saved_nft.exists())
        self.assertFalse(self.unit.exists())
        self.wait_for_revert()
        self.assertEqual(self.nft_ruleset(), '')
        self.assertFalse(self.saved_nft.exists())
        self.assertIn('was not confirmed', self.revert_log.read_text())
        self.assertFalse(self.marker.exists())

    def test_nft_confirm_keeps_the_rules_and_saves_them(self):
        self.use_nft()
        self.block('--test', '3', ALLOW_SENTRY='false')
        tested = self.nft_ruleset()
        self.block('--confirm')
        self.assertFalse(self.marker.exists())
        time.sleep(5)
        self.assertEqual(self.nft_ruleset(), tested)
        self.assertNotIn('delete table', self.log.read_text())
        # The saved file is the one that was tested, even though --confirm ran without ALLOW_SENTRY.
        self.assertEqual(self.saved_nft.read_text(), generate('nft', ALLOW_SENTRY='false').stdout)

    def test_confirm_without_a_pending_test_fails_and_saves_nothing(self):
        self.use_nft()
        result = self.run_script('block_internet_access.sh', '--confirm')
        self.assertEqual(result.returncode, 1)
        self.assertIn('No --test run is pending', result.stderr)
        self.assertFalse(self.saved_nft.exists())

    def test_plain_block_cancels_a_pending_test(self):
        self.use_nft()
        self.block('--test', '3')
        self.block()
        time.sleep(5)
        self.assertIn('table inet free_sleep {', self.nft_ruleset())
        self.assertNotIn('delete table', self.log.read_text())

    def test_invalid_test_duration_changes_nothing(self):
        self.use_nft()
        for arguments in (['--test'], ['--test', '0'], ['--test', '1m'], ['--test', '-5'], ['--bogus']):
            result = self.run_script('block_internet_access.sh', *arguments)
            self.assertEqual(result.returncode, 2, arguments)
        self.assertEqual(self.log.read_text(), '')
        self.assertFalse(self.marker.exists())

    def test_iptables_block_twice_gives_identical_rules_and_saves_them(self):
        self.use_iptables()
        self.block()
        first = self.iptables_save()
        self.block()
        self.assertEqual(self.iptables_save(), first)
        for family in ('iptables', 'ip6tables'):
            rules = first[family].splitlines()
            self.assertEqual(rules.count('-A INPUT -j FREESLEEP_IN'), 1, family)
            self.assertEqual(rules.count('-A OUTPUT -j FREESLEEP_OUT'), 1, family)
            self.assertEqual((self.root / 'etc/iptables' / (family + '.rules')).read_text(), first[family])

    def test_iptables_unblock_restores_the_rules_from_before_the_block(self):
        self.use_iptables(existing_rules=['-p tcp --dport 22 -j ACCEPT'])
        before = self.iptables_save()
        self.block()
        self.assertNotEqual(self.iptables_save(), before)
        self.unblock()
        self.unblock()
        self.assertEqual(self.iptables_save(), before)

    def test_iptables_test_run_reverts_to_the_rules_from_before(self):
        self.use_iptables(existing_rules=['-p tcp --dport 22 -j ACCEPT'])
        before = self.iptables_save()
        self.block('--test', '3')
        self.assertIn('-A INPUT -j FREESLEEP_IN', self.iptables_save()['iptables'])
        self.assertFalse((self.root / 'etc/iptables/iptables.rules').exists())
        self.wait_for_revert()
        self.assertEqual(self.iptables_save(), before)
        self.assertFalse((self.root / 'etc/iptables/iptables.rules').exists())

    # The old block script put its rules straight into INPUT/OUTPUT, ending in a DROP, and saved them
    # to /etc/iptables, which the Pod's boot may restore.
    OLD_INPUT = ['-s 192.168.0.0/16 -j ACCEPT', '-i lo -j ACCEPT', '-j DROP']
    OLD_OUTPUT = ['-d 192.168.0.0/16 -j ACCEPT', '-o lo -j ACCEPT', '-j DROP']

    def leave_old_block(self):
        """Old rules live in both families and saved to /etc/iptables, as the old script left them."""
        saved = self.root / 'etc/iptables'
        saved.mkdir(parents=True)
        for family in ('iptables', 'ip6tables'):
            chains = {'INPUT': list(self.OLD_INPUT), 'FORWARD': [], 'OUTPUT': list(self.OLD_OUTPUT)}
            (self.state / (family + '.json')).write_text(json.dumps(chains))
            (saved / (family + '.rules')).write_text(self.iptables_save()[family])

    def assert_old_block_cleared(self, saved_before):
        backup = self.root / 'persistent/free-sleep-data/firewall-legacy-backup'
        for family, rules in self.iptables_save().items():
            self.assertNotIn('-j DROP', rules, family)
            self.assertFalse((self.root / 'etc/iptables' / (family + '.rules')).exists(), family)
            self.assertEqual((backup / (family + '.rules')).read_text(), saved_before[family], family)

    def test_nft_unblock_clears_and_moves_aside_the_old_scripts_rules(self):
        self.use_nft()
        self.use_iptables()
        self.leave_old_block()
        saved_before = self.iptables_save()
        self.block()
        self.unblock()
        self.assertEqual(self.nft_ruleset(), '')
        self.assert_old_block_cleared(saved_before)
        self.unblock()

    def test_iptables_unblock_clears_and_moves_aside_the_old_scripts_rules(self):
        self.use_iptables()
        self.leave_old_block()
        saved_before = self.iptables_save()
        self.unblock()
        self.assert_old_block_cleared(saved_before)

    def test_unblock_without_old_rules_flushes_nothing_and_keeps_saved_rules(self):
        self.use_iptables(existing_rules=['-p tcp --dport 22 -j ACCEPT'])
        self.block()
        saved = (self.root / 'etc/iptables/iptables.rules').read_text()
        self.unblock()
        self.assertIn('-A INPUT -p tcp --dport 22 -j ACCEPT', self.iptables_save()['iptables'])
        self.assertEqual((self.root / 'etc/iptables/iptables.rules').read_text(), saved)
        self.assertNotIn('iptables -F\n', self.log.read_text())


if __name__ == '__main__':
    unittest.main()
