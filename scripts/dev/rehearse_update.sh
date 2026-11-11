#!/bin/bash
# Rehearses an update on a real Pod from a git ref, the way update.sh does it, while update.sh
# cannot (it downloads the installer from GitHub, and the repository is private). Run it on your
# computer, from a checkout:
#
#   scripts/dev/rehearse_update.sh [git-ref] [ssh-host]     install the ref (defaults: HEAD, eightless)
#   scripts/dev/rehearse_update.sh --rollback [ssh-host]    put back the code and database from before
#
# The ref must be committed: uncommitted changes are not in the zip. The Pod half
# (pod_rehearsal.sh) snapshots the database, installs the ref with INSTALL_ZIP, checks the result
# and prints REHEARSAL RESULT: PASS or FAIL. A copy of the snapshot is saved on this computer.

# Paths and the stamp in the ssh commands are meant to expand here, before ssh sends them.
# shellcheck disable=SC2029
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
POD_WORK=/tmp/eightless-rehearsal

if [ "${1:-}" = "--rollback" ]; then
  HOST="${2:-eightless}"
  ssh "$HOST" "mkdir -p $POD_WORK"
  scp -q "$SCRIPT_DIR/pod_rehearsal.sh" "$HOST:$POD_WORK/pod_rehearsal.sh"
  ssh "$HOST" "bash $POD_WORK/pod_rehearsal.sh rollback"
  exit
fi

REF="${1:-HEAD}"
HOST="${2:-eightless}"
COMMIT="$(git rev-parse --verify "$REF^{commit}")"
if [ -n "$(git status --porcelain)" ]; then
  echo "Note: this checkout has uncommitted changes; they are not part of $REF and are not installed."
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
LOCAL_DIR="${REHEARSAL_DIR:-$HOME/eightless-rehearsals}/$STAMP"
POD_REHEARSAL_DIR="/persistent/free-sleep-data/rehearsal-$STAMP"
mkdir -p "$LOCAL_DIR"

echo "Rehearsing $REF ($(git log -1 --format='%h %s' "$COMMIT")) on $HOST"
ssh -o ConnectTimeout=10 "$HOST" true

# The zip and installer come from the same commit, as a release would ship them.
git archive --format=zip --prefix=eightless-main/ -o "$LOCAL_DIR/eightless.zip" "$COMMIT"
git show "$COMMIT:scripts/install.sh" >"$LOCAL_DIR/install.sh"
ssh "$HOST" "rm -rf $POD_WORK && mkdir -p $POD_WORK"
scp -q "$LOCAL_DIR/eightless.zip" "$LOCAL_DIR/install.sh" "$SCRIPT_DIR/pod_rehearsal.sh" "$HOST:$POD_WORK/"

# Runs detached on the Pod: losing this SSH session does not stop the install halfway.
ssh "$HOST" "systemd-run --unit=eightless-rehearsal-$STAMP --collect bash $POD_WORK/pod_rehearsal.sh install $STAMP"

# Follows the Pod's log until the result line (up to 30 minutes).
printed=0
result=""
for _ in $(seq 1 600); do
  sleep 3
  log="$(ssh -o ConnectTimeout=10 "$HOST" "cat $POD_REHEARSAL_DIR/rehearsal.log 2>/dev/null" || true)"
  total="$(printf '%s\n' "$log" | wc -l)"
  if [ "$total" -gt "$printed" ]; then
    printf '%s\n' "$log" | tail -n +"$((printed + 1))"
    printed="$total"
  fi
  result="$(printf '%s\n' "$log" | grep -o 'REHEARSAL RESULT: [A-Z]*' || true)"
  [ -n "$result" ] && break
done

scp -q "$HOST:$POD_REHEARSAL_DIR/free-sleep.db" "$LOCAL_DIR/free-sleep-before.db" 2>/dev/null || true
scp -q "$HOST:$POD_REHEARSAL_DIR/rehearsal.log" "$LOCAL_DIR/rehearsal.log" 2>/dev/null || true
echo
echo "Saved on this computer: $LOCAL_DIR"
if [ -z "$result" ]; then
  echo "No result after 30 minutes. The log is on the Pod: $POD_REHEARSAL_DIR/rehearsal.log"
  exit 1
fi
[ "$result" = "REHEARSAL RESULT: PASS" ]
