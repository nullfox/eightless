#!/bin/sh
# Started in the background by `block_internet_access.sh --test`.
# Usage: revert_after.sh SECONDS TEST_ID BLOCK_PID
# Waits SECONDS, and until BLOCK_PID (the --test run still loading the rules) has exited, then removes the
# firewall rules unless --confirm, a newer --test or a plain block has claimed or replaced TEST_ID.
set -eu

FIREWALL_DIR=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=scripts/firewall/common.sh
. "$FIREWALL_DIR/common.sh"

sleep "$1"
while kill -0 "$3" 2>/dev/null; do
  sleep 1
done
# rm succeeds for only one of this timer and --confirm, so they cannot both act on the same test.
if [ "$(cat "$TEST_MARKER" 2>/dev/null)" = "$2" ] && rm "$TEST_MARKER" 2>/dev/null; then
  echo "$(date '+%Y-%m-%d %H:%M:%S') Test $2 was not confirmed; removing the firewall rules."
  sh "$FIREWALL_DIR/../unblock_internet_access.sh"
fi
