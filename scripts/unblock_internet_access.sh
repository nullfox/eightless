#!/bin/sh
# Removes the rules that block_internet_access.sh added and leaves every other rule as it was. Safe to run
# when nothing is blocked. Also cancels a pending `block_internet_access.sh --test`.
#
# This changes the running rules only, as the old script did: the saved rules stay, so the next boot blocks
# again. update.sh and enable_biometrics.sh rely on that by calling this, doing their work, then blocking.
# Unlike the old script, it no longer flushes every filter and nat chain, except to clear rules left by
# the old block script (see remove_old_block).
set -eu

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=scripts/firewall/common.sh
. "$SCRIPT_DIR/firewall/common.sh"

# Deletes every jump from a built-in chain to ours, then our chain, if they exist.
remove_chain() {
  while "$1" -C "$2" -j "$3" 2>/dev/null; do
    "$1" -D "$2" -j "$3"
  done
  if "$1" -S "$3" >/dev/null 2>&1; then
    "$1" -F "$3"
    "$1" -X "$3"
  fi
}

# True when the iptables rules on stdin end in the old block script's DROP in a built-in chain. The new
# scripts only ever DROP inside their own chains.
has_old_drop() {
  grep -qxE -e '-A (INPUT|OUTPUT) -j DROP'
}

# The old block script added its rules straight to INPUT/OUTPUT and saved them to /etc/iptables. Removing
# our table or chains leaves them blocking, and boot may restore them. Clears them the way the old unblock
# did (flush every chain) and moves their saved files aside, only when they are present.
remove_old_block() {
  for command in iptables ip6tables; do
    command -v "$command" >/dev/null 2>&1 || continue
    if "$command" -S | has_old_drop; then
      echo "Removing rules left by the old block script ($command)..."
      "$command" -F
      "$command" -X
      if [ "$command" = iptables ]; then
        "$command" -t nat -F
        "$command" -t nat -X
      fi
    fi
    saved="$IPTABLES_RULES_DIR/$command.rules"
    if [ -f "$saved" ] && has_old_drop < "$saved"; then
      mkdir -p "$LEGACY_BACKUP_DIR"
      mv "$saved" "$LEGACY_BACKUP_DIR/$command.rules"
      echo "Moved $saved to $LEGACY_BACKUP_DIR so boot stops restoring the old block."
    fi
  done
}

echo "Unblocking internet access..."
rm -f "$TEST_MARKER" "$PENDING_FILE"
if [ "$(firewall_backend)" = nft ]; then
  if nft list table "$NFT_FAMILY" "$NFT_TABLE" >/dev/null 2>&1; then
    nft delete table "$NFT_FAMILY" "$NFT_TABLE"
  fi
else
  for command in iptables ip6tables; do
    remove_chain "$command" INPUT "$CHAIN_IN"
    remove_chain "$command" OUTPUT "$CHAIN_OUT"
  done
fi
remove_old_block
echo "Unblocked internet access!"
