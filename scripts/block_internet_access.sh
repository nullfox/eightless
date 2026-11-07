#!/bin/sh
# Blocks internet access. Loopback, the LAN (RFC1918, link-local, IPv6 ULA), NTP and, unless
# ALLOW_SENTRY=false, the Sentry addresses in firewall/sentry_ips.txt stay reachable.
#
# Usage:
#   block_internet_access.sh             apply the rules and keep them across reboots
#   block_internet_access.sh --test N    apply the rules for N seconds only, without saving them. They are
#                                        removed by themselves unless --confirm runs first, so a mistake over
#                                        SSH cannot lock you out. A reboot during the test also removes them.
#   block_internet_access.sh --confirm   keep the rules of the pending --test and save them for reboots
#   ALLOW_SENTRY=false block_internet_access.sh ...   leave out the Sentry addresses
#
# Rehearse every change with --test: run `--test 120`, check SSH and the web UI from another device, then
# run `--confirm` within the 120 seconds. Each --test replaces the previous pending one.
#
# With nft: table inet free_sleep, saved to /persistent/free-sleep-data/firewall.nft and loaded at boot by
# free-sleep-firewall.service. Without nft: chains FREESLEEP_IN/FREESLEEP_OUT for IPv4 and IPv6, jumped to
# first from INPUT and OUTPUT, saved to /etc/iptables/iptables.rules and ip6tables.rules as the old script
# did. Which of these the Pod's boot actually loads is unverified (P0-2).
# Running this again replaces the rules instead of adding to them. unblock_internet_access.sh removes them.
set -eu

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=scripts/firewall/common.sh
. "$SCRIPT_DIR/firewall/common.sh"
GENERATE="$SCRIPT_DIR/firewall/generate_ruleset.sh"
BACKEND=$(firewall_backend)

usage() {
  echo "Usage: $0 [--test SECONDS | --confirm]" >&2
  exit 2
}

# Inserts a jump from a built-in chain to ours unless it is already there.
add_jump() {
  if ! "$1" -C "$2" -j "$3" 2>/dev/null; then
    "$1" -I "$2" 1 -j "$3"
  fi
}

# Loads the rules into the running kernel without saving them.
apply_rules() {
  if [ "$BACKEND" = nft ]; then
    sh "$GENERATE" nft > "$PENDING_FILE"
    nft -f "$PENDING_FILE"
  else
    for command in iptables ip6tables; do
      rules=$(sh "$GENERATE" "$command")
      printf '%s\n' "$rules" | "$command-restore" --noflush
      add_jump "$command" INPUT "$CHAIN_IN"
      add_jump "$command" OUTPUT "$CHAIN_OUT"
    done
  fi
  if [ "${ALLOW_SENTRY:-}" = "false" ]; then
    echo "Sentry addresses are blocked."
  else
    echo "Sentry addresses are allowed, so error reports can be sent if you turn them on in the UI (off by default)."
    echo "To block them too, run: ALLOW_SENTRY=false sh $0"
  fi
}

# Saves the loaded rules so that the next boot loads them again.
save_rules() {
  if [ "$BACKEND" = nft ]; then
    mv "$PENDING_FILE" "$FIREWALL_FILE"
    cat > "$NFT_UNIT_FILE" <<EOF
[Unit]
Description=Free Sleep firewall (nftables)
DefaultDependencies=no
Before=network-pre.target
Wants=network-pre.target
RequiresMountsFor=$(dirname "$FIREWALL_FILE")
ConditionPathExists=$FIREWALL_FILE

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=$(command -v nft) -f $FIREWALL_FILE

[Install]
WantedBy=multi-user.target
EOF
    systemctl daemon-reload
    systemctl enable free-sleep-firewall.service
  else
    mkdir -p "$IPTABLES_RULES_DIR"
    iptables-save > "$IPTABLES_RULES_DIR/iptables.rules.tmp"
    ip6tables-save > "$IPTABLES_RULES_DIR/ip6tables.rules.tmp"
    mv "$IPTABLES_RULES_DIR/iptables.rules.tmp" "$IPTABLES_RULES_DIR/iptables.rules"
    mv "$IPTABLES_RULES_DIR/ip6tables.rules.tmp" "$IPTABLES_RULES_DIR/ip6tables.rules"
  fi
}

# NTP stays allowed so the clock keeps working. The servers are IP addresses (time.google.com, then
# time.cloudflare.com) because these rules drop DNS unless the Pod's resolver is on the LAN. A drop-in
# overrides timesyncd.conf, and one Pod 5 was seen shipping one with hostnames, so write that as well.
configure_time_sync() {
  mkdir -p /etc/systemd/timesyncd.conf.d
  for config in /etc/systemd/timesyncd.conf /etc/systemd/timesyncd.conf.d/local.conf; do
    cat > "$config" <<EOF
[Time]
NTP=216.239.35.0 216.239.35.4 216.239.35.8 216.239.35.12
FallbackNTP=162.159.200.1 162.159.200.123
RootDistanceMaxSec=5
PollIntervalMinSec=32
PollIntervalMaxSec=2048
EOF
  done
  systemctl restart systemd-timesyncd
}

# Starts the background timer that removes the rules after $1 seconds unless --confirm claims the run first.
start_revert_timer() {
  test_id="$(date +%s)-$$"
  mkdir -p "$(dirname "$TEST_MARKER")" "$(dirname "$REVERT_LOG")"
  echo "$test_id" > "$TEST_MARKER"
  # nohup and the redirects keep the timer alive after the SSH session that started it closes.
  nohup sh "$SCRIPT_DIR/firewall/revert_after.sh" "$1" "$test_id" "$$" >> "$REVERT_LOG" 2>&1 < /dev/null &
}

case "${1:-}" in
  "")
    [ $# -eq 0 ] || usage
    echo "Blocking internet access ($BACKEND)..."
    # A plain block supersedes a pending test, so its timer must not remove these rules.
    rm -f "$TEST_MARKER"
    apply_rules
    save_rules
    configure_time_sync
    echo "Blocked WAN internet access successfully!"
    ;;
  --test)
    [ $# -eq 2 ] || usage
    case "$2" in
      "" | *[!0-9]*) usage ;;
    esac
    [ "$2" -gt 0 ] || usage
    # The timer starts before the rules load, so a failure or a dropped SSH session part-way through is
    # still reverted. It waits for this script to exit before reverting, so the two never interleave.
    start_revert_timer "$2"
    echo "Testing the block ($BACKEND) for $2 seconds..."
    apply_rules
    configure_time_sync
    echo "The rules are active but not saved. They are removed in $2 seconds unless you run:"
    echo "  sh $0 --confirm"
    ;;
  --confirm)
    [ $# -eq 1 ] || usage
    # rm succeeds for only one of --confirm and the timer, so they cannot both act on the same test.
    if ! rm "$TEST_MARKER" 2>/dev/null; then
      echo "No --test run is pending (it may already have been reverted). Nothing was saved." >&2
      exit 1
    fi
    save_rules
    echo "Confirmed: the rules are saved and stay active after a reboot."
    ;;
  *) usage ;;
esac
