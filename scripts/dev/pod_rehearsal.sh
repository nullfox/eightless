#!/bin/bash
# The Pod half of rehearse_update.sh; runs as root.
#
#   pod_rehearsal.sh install <stamp>   update from /tmp/eightless-rehearsal/{eightless.zip,install.sh}
#   pod_rehearsal.sh rollback          put back the code and database from the latest rehearsal
#
# install follows update.sh: stop the services, back up the database, move the installed code
# aside, run the installer, put the old code back if it fails, start the services, block the
# internet again. Then it checks the result against the snapshot. The old code and the snapshot
# stay on the Pod for rollback.
set -euo pipefail
export PATH="/usr/sbin:/sbin:/usr/bin:/bin"

DATA=/persistent/free-sleep-data
DB="$DATA/free-sleep.db"
APP_DIR=/home/dac/free-sleep
OLD_CODE=/home/dac/free-sleep-rehearsal-backup
WORK=/tmp/eightless-rehearsal
HEALTH_URL=http://127.0.0.1:3000/api/health

log() { echo "[$(date '+%H:%M:%S')] $*"; }

# Prints one health component as "status - message", or "missing".
health_component() {
  curl -fs --max-time 5 "$HEALTH_URL" 2>/dev/null | python3 -c '
import json, sys
name = sys.argv[1]
for component in json.load(sys.stdin)["components"]:
    if component["name"] == name:
        print(component["status"], "-", component["message"]); break
else:
    print("missing")' "$1" 2>/dev/null || echo "unreachable"
}

# Waits up to $2 seconds for `health_component $1` to start with "ok".
wait_for_component() {
  for _ in $(seq 1 "$2"); do
    case "$(health_component "$1")" in ok*) return 0 ;; esac
    sleep 1
  done
  return 1
}

# Starts the server and the services that were running, as update.sh's restore does.
start_services() {
  systemctl enable free-sleep || true
  systemctl start free-sleep || true
  for service_name in $1; do
    [ "$service_name" = free-sleep ] || systemctl start "$service_name" || true
  done
}

# Waits for the server, then for Franken; restarts frank once if it does not connect.
wait_for_pod() {
  if ! wait_for_component http 90; then
    log "The server did not answer $HEALTH_URL within 90 s."
    return 1
  fi
  if wait_for_component driver 60; then return 0; fi
  log "Franken has not connected after 60 s ($(health_component driver)); restarting frank."
  echo "frank needed a restart" >>"$REHEARSAL_DIR/notes"
  systemctl restart frank
  wait_for_component driver 60
}

rollback() {
  REHEARSAL_DIR="$(find "$DATA" -maxdepth 1 -type d -name 'rehearsal-*' | sort | tail -1)"
  [ -n "$REHEARSAL_DIR" ] || { echo "No rehearsal found under $DATA." >&2; exit 1; }
  [ -d "$OLD_CODE" ] || { echo "$OLD_CODE is missing; nothing to roll back to." >&2; exit 1; }
  log "Rolling back to the state before $REHEARSAL_DIR"
  active=""
  for service_name in free-sleep-stream free-sleep; do
    if systemctl is-active --quiet "$service_name"; then
      active="$service_name $active"
      systemctl stop "$service_name"
    fi
  done
  rm -rf "$APP_DIR"
  mv "$OLD_CODE" "$APP_DIR"
  rm -f "$DB-wal" "$DB-shm"
  cp "$REHEARSAL_DIR/free-sleep.db" "$DB"
  read -r owner mode <"$REHEARSAL_DIR/db-owner"
  chown "$owner" "$DB"
  chmod "$mode" "$DB"
  start_services "$active"
  if wait_for_pod; then log "Rolled back; the server is up."; else log "Rolled back, but check health."; fi
  log "Health: $(curl -fs --max-time 5 "$HEALTH_URL" || echo unreachable)"
}

failures=0
# Runs a check command and logs PASS or FAIL with its label.
check() {
  local label="$1"
  shift
  if "$@"; then
    log "PASS  $label"
  else
    log "FAIL  $label"
    failures=$((failures + 1))
  fi
}

firewall_on() {
  iptables -S 2>/dev/null | grep -q FREESLEEP || nft list table inet free_sleep >/dev/null 2>&1
}

# Every row of the tables the user sets up, for before/after comparison.
user_data() {
  python3 - "$1" <<'PYTHON'
import json, sqlite3, sys
connection = sqlite3.connect(f'file:{sys.argv[1]}?mode=ro', uri=True)
tables = ['settings', 'side_settings', 'schedule_days', 'schedule_temperature_steps',
          'feature_flags', 'autopilot_config']
existing = {row[0] for row in connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
print(json.dumps({table: [list(row) for row in connection.execute(f'SELECT * FROM "{table}" ORDER BY 1, 2')]
                  for table in tables if table in existing}, sort_keys=True))
PYTHON
}

# Row counts of every table, one "table count" line each.
row_counts() {
  python3 - "$1" <<'PYTHON'
import sqlite3, sys
connection = sqlite3.connect(f'file:{sys.argv[1]}?mode=ro', uri=True)
for (table,) in connection.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"):
    print(table, connection.execute(f'SELECT count(*) FROM "{table}"').fetchone()[0])
PYTHON
}

# Runs on any exit from install: an error part-way must not leave the Pod without its code, with
# the server stopped or with the internet unblocked.
finish_install() {
  local status=$?
  [ "$finished" = true ] && return
  if [ ! -d "$APP_DIR" ] && [ -d "$OLD_CODE" ]; then
    mv "$OLD_CODE" "$APP_DIR"
    log "Put the old code back after an error."
  fi
  start_services "$active"
  sh "$APP_DIR/scripts/block_internet_access.sh" || log "Could not re-apply the internet block."
  log "REHEARSAL RESULT: FAIL (stopped early, exit $status)"
}

install() {
  local stamp="$1"
  REHEARSAL_DIR="$DATA/rehearsal-$stamp"
  if [ -d "$OLD_CODE" ]; then
    echo "$OLD_CODE exists from an earlier rehearsal. Roll back or delete it first." >&2
    exit 1
  fi
  if [ ! -f "$WORK/eightless.zip" ] || [ ! -f "$WORK/install.sh" ]; then
    echo "Missing $WORK/eightless.zip or $WORK/install.sh." >&2
    exit 1
  fi
  mkdir -p "$REHEARSAL_DIR"
  exec > >(tee -a "$REHEARSAL_DIR/rehearsal.log") 2>&1
  finished=false
  active=""
  trap finish_install EXIT

  log "== Before"
  log "Health: $(curl -fs --max-time 5 "$HEALTH_URL" || echo unreachable)"
  stat -c '%U:%G %a' "$DB" >"$REHEARSAL_DIR/db-owner"
  log "Database owner and mode: $(cat "$REHEARSAL_DIR/db-owner")"
  log "Node: $(sudo -u dac /home/dac/.volta/bin/node -v 2>/dev/null || echo unknown)"

  log "== Stopping the services"
  for service_name in free-sleep-stream free-sleep; do
    if systemctl is-active --quiet "$service_name"; then
      active="$service_name $active"
      systemctl stop "$service_name"
    fi
  done
  log "Were running: ${active:-none}"

  log "== Snapshot"
  python3 "$APP_DIR/scripts/sqlite_maintenance.py" backup "$DB" "$REHEARSAL_DIR/free-sleep.db" --checkpoint
  mkdir -p "$REHEARSAL_DIR/files"
  cp -p "$DATA"/*_cap_baseline.json "$DATA"/dac_sock_path.txt "$REHEARSAL_DIR/files/" 2>/dev/null || true
  log "Saved (integrity checked) to $REHEARSAL_DIR/free-sleep.db"

  log "== Installing"
  systemctl disable free-sleep
  sh "$APP_DIR/scripts/unblock_internet_access.sh"
  mv "$APP_DIR" "$OLD_CODE"
  installed=true
  (cd /tmp && INSTALL_ZIP="$WORK/eightless.zip" bash "$WORK/install.sh") || installed=false
  if [ "$installed" != true ] || [ ! -d "$APP_DIR" ]; then
    log "The installer failed; putting the old code back (the database stays, as update.sh does)."
    rm -rf "$APP_DIR"
    mv "$OLD_CODE" "$APP_DIR"
  fi
  start_services "$active"
  sh "$APP_DIR/scripts/block_internet_access.sh"

  log "== Checks"
  check "installer finished" [ "$installed" = true ]
  check "server healthy and Franken connected" wait_for_pod
  log "Health: $(curl -fs --max-time 5 "$HEALTH_URL" || echo unreachable)"

  if [ "$installed" = true ]; then
    local folders named
    folders="$(find "$APP_DIR/server/drizzle" -mindepth 1 -maxdepth 1 -type d | wc -l)"
    named="$(python3 -c "
import sqlite3
connection = sqlite3.connect('file:$DB?mode=ro', uri=True)
print(connection.execute('SELECT count(name) FROM __drizzle_migrations').fetchone()[0])" 2>/dev/null || echo 0)"
    check "migrations recorded by name: $named of $folders" [ "$named" = "$folders" ]
    check "no better-sqlite3 installed" test ! -e "$APP_DIR/node_modules/better-sqlite3"
  fi

  local before_data after_data
  before_data="$(user_data "$REHEARSAL_DIR/free-sleep.db")"
  after_data="$(user_data "$DB")"
  check "settings, schedules, flags and Autopilot config unchanged" [ "$before_data" = "$after_data" ]

  local fewer=""
  while read -r table before; do
    after="$(row_counts "$DB" | awk -v table="$table" '$1 == table { print $2 }')"
    log "  rows in $table: $before -> ${after:-missing}"
    if [ -z "$after" ] || [ "$after" -lt "$before" ]; then fewer="$fewer $table"; fi
  done < <(row_counts "$REHEARSAL_DIR/free-sleep.db")
  check "no table lost rows${fewer:+ (lost:$fewer)}" [ -z "$fewer" ]

  if [[ "$active" == *free-sleep-stream* ]]; then
    check "biometrics streamer running again" systemctl is-active --quiet free-sleep-stream
  fi
  check "internet block back on" firewall_on
  for baseline in "$DATA"/*_cap_baseline.json; do
    [ -e "$baseline" ] || continue
    if sudo -u dac test -r "$baseline"; then
      log "OK    dac can read $(basename "$baseline")"
    else
      log "WARN  dac cannot read $(basename "$baseline"): chmod 644 it (an older calibration wrote it 0600)"
    fi
  done
  [ -f "$REHEARSAL_DIR/notes" ] && log "Notes: $(tr '\n' ';' <"$REHEARSAL_DIR/notes")"

  finished=true
  log "Old code: $OLD_CODE   Snapshot: $REHEARSAL_DIR/free-sleep.db"
  log "Keep the result:  rm -rf $OLD_CODE     Undo it:  scripts/dev/rehearse_update.sh --rollback"
  if [ "$failures" -eq 0 ]; then log "REHEARSAL RESULT: PASS"; else log "REHEARSAL RESULT: FAIL ($failures)"; fi
}

case "${1:-}" in
  install) install "${2:?usage: pod_rehearsal.sh install <stamp>}" ;;
  rollback) rollback ;;
  *)
    echo "usage: pod_rehearsal.sh install <stamp> | rollback" >&2
    exit 2
    ;;
esac
