# Names and paths shared by the firewall scripts. Sourced, not run.
# shellcheck shell=sh disable=SC2034

# nftables: one table holds every rule, so removing it removes the block.
NFT_FAMILY="inet"
NFT_TABLE="free_sleep"
# iptables: one chain per direction, because -i/-o and -s/-d mean different things on input and output.
CHAIN_IN="FREESLEEP_IN"
CHAIN_OUT="FREESLEEP_OUT"

# The nft ruleset loaded at boot, and the one a --test run has loaded but not confirmed.
FIREWALL_FILE="/persistent/free-sleep-data/firewall.nft"
PENDING_FILE="/persistent/free-sleep-data/firewall.nft.pending"
NFT_UNIT_FILE="/etc/systemd/system/free-sleep-firewall.service"
# Saved iptables rules; the Pod's boot restores them (verify in P0-2).
IPTABLES_RULES_DIR="/etc/iptables"
# Where unblock moves rules saved by the old block script, so boot stops restoring them.
LEGACY_BACKUP_DIR="/persistent/free-sleep-data/firewall-legacy-backup"
# Holds the id of the pending --test run. /run is cleared at boot, as are unconfirmed rules.
TEST_MARKER="/run/free-sleep-firewall-test"
REVERT_LOG="/persistent/free-sleep-data/logs/firewall.log"

# Prints "nft" when nftables is available, otherwise "iptables".
firewall_backend() {
  if command -v nft >/dev/null 2>&1; then
    echo nft
  else
    echo iptables
  fi
}
