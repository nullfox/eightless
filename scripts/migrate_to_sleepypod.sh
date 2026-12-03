#!/bin/bash
# Migrates a Pod from eightless to sleepypod Core, following
# https://sleepypod.github.io/core/migrating-from-free-sleep/
#
# Eightless keeps free-sleep's unit names and paths, so sleepypod's installer recognises it and its
# --purge-free-sleep flag removes it. That flag deletes /persistent/free-sleep-data without a backup and does
# not know what eightless added on top (the nft firewall, the update guard in /persistent/free-sleep-maintenance,
# the fs-* shell aliases). This script covers both around the installer.
#
# Run on the Pod as root. Arguments are passed on to sleepypod's installer:
#   bash /home/dac/free-sleep/scripts/migrate_to_sleepypod.sh --ssh-key "ssh-ed25519 AAAA..."
#   bash /home/dac/free-sleep/scripts/migrate_to_sleepypod.sh --no-ssh
#
# MIGRATE_ROOT prefixes every path, for the tests; on a Pod it is empty.
set -euo pipefail

ROOT="${MIGRATE_ROOT:-}"
INSTALLER_URL="https://raw.githubusercontent.com/sleepypod/core/main/scripts/install"
INSTALLER_PATH="$ROOT/tmp/sleepypod-install"
INSTALLER_LOG="$ROOT/tmp/sleepypod-install.log"
EIGHTLESS_DIR="$ROOT/home/dac/free-sleep"
EIGHTLESS_DATA_DIR="$ROOT/persistent/free-sleep-data"
# The backup goes beside the data folder, not in it, so the purge leaves it alone.
BACKUP_FOLDER="$ROOT/persistent"
SYSTEMD_DIR="$ROOT/etc/systemd/system"
ROOT_PROFILE="$ROOT/home/root/.profile"
# The highest GLIBCXX_3.4.N that the better-sqlite3 prebuilt in sleepypod/core's pnpm-lock.yaml (12.11.1)
# needs, measured on 2026-11-12. The Pod's first eightless install failed on 13.0.3, which needs 3.4.29.
# Measure again if sleepypod changes better-sqlite3's version.
REQUIRED_LIBSTDCXX_MINOR=20

TIMESTAMP=$(date +%Y%m%d-%H%M%S)
BACKUP_FILE="$BACKUP_FOLDER/eightless-backup-$TIMESTAMP.tar.gz"
FACTS_FILE="$BACKUP_FOLDER/eightless-migration-facts-$TIMESTAMP.txt"

# What this script has changed so far, so that a failure can put it back.
STOPPED_SERVICES=""
FIREWALL_WAS_OPENED=false

heading() {
  printf '\n== %s\n' "$*"
}

die() {
  echo "Error: $*" >&2
  exit 1
}

# Prints the highest N of GLIBCXX_3.4.N that the Pod's libstdc++ provides, or nothing when none can be read.
highest_libstdcxx_minor() {
  grep -aoh 'GLIBCXX_3\.4\.[0-9]*' \
    "$ROOT"/usr/lib/libstdc++.so.6* "$ROOT"/lib/libstdc++.so.6* \
    "$ROOT"/usr/lib64/libstdc++.so.6* "$ROOT"/lib64/libstdc++.so.6* 2>/dev/null \
    | sed 's/.*\.//' | sort -n | tail -n 1 || true
}

# Prints what decides whether sleepypod will run on this Pod, and what to compare after the install.
print_pod_facts() {
  local highest_minor
  echo "dac.sock path eightless recorded: $(cat "$EIGHTLESS_DATA_DIR/dac_sock_path.txt" 2>/dev/null || echo none)"
  echo "DAC_SOCKET in frank.sh:           $(grep -o 'DAC_SOCKET=[^ "]*dac\.sock' "$ROOT/opt/eight/bin/frank.sh" 2>/dev/null | head -n 1 || echo none)"
  echo "DAC_SOCKET in frank.service:      $(grep -o 'DAC_SOCKET=[^ "]*dac\.sock' "$ROOT/lib/systemd/system/frank.service" 2>/dev/null | head -n 1 || echo none)"
  echo "(sleepypod reads only frank.sh. Without it, it uses an existing socket file, or an unverified fallback.)"

  highest_minor=$(highest_libstdcxx_minor)
  if [ -n "$highest_minor" ] && [ "$highest_minor" -ge "$REQUIRED_LIBSTDCXX_MINOR" ]; then
    echo "libstdc++: provides GLIBCXX_3.4.$highest_minor, enough for sleepypod's better-sqlite3 (needs 3.4.$REQUIRED_LIBSTDCXX_MINOR)"
  else
    echo "WARNING: libstdc++ provides GLIBCXX_3.4.${highest_minor:-none}; sleepypod's better-sqlite3 needs GLIBCXX_3.4.$REQUIRED_LIBSTDCXX_MINOR."
    echo "         If it does not load, sleepypod.service will fail after eightless is already removed."
  fi

  if [ -d "$ROOT/persistent/jetstream" ] && systemctl cat nats-server.service >/dev/null 2>&1; then
    echo "Firmware: NATS. Sleepypod leaves frank.sh alone."
  else
    echo "Firmware: RAW files. Sleepypod patches /opt/eight/bin/frank.sh, adds a frank.service drop-in and mounts a"
    echo "          500 MB tmpfs at /persistent/biometrics. Going back to eightless means running sp-uninstall first."
  fi
}

# Asks for a typed confirmation, because the installer deletes /persistent/free-sleep-data.
confirm() {
  local answer
  printf '\nType "migrate" to back up the data, remove eightless and install sleepypod Core: '
  read -r answer
  [ "$answer" = migrate ] || die "not confirmed; nothing was changed"
}

# Stops the eightless services, noting each one so that a failure can start it again.
stop_eightless_services() {
  local service
  for service in free-sleep-stream free-sleep; do
    if systemctl is-active --quiet "$service"; then
      STOPPED_SERVICES="$service $STOPPED_SERVICES"
      systemctl stop "$service"
    fi
  done
}

# Archives the data folder (stopped services leave the database consistent) and checks the archive reads back.
back_up_data() {
  local needed_kilobytes available_kilobytes
  needed_kilobytes=$(du -sk "$EIGHTLESS_DATA_DIR" | awk '{print $1}')
  available_kilobytes=$(df -Pk "$BACKUP_FOLDER" | awk 'NR==2 {print $4}')
  [ "$available_kilobytes" -gt "$needed_kilobytes" ] \
    || die "$BACKUP_FOLDER has ${available_kilobytes} KB free; the data needs ${needed_kilobytes} KB"

  tar -czf "$BACKUP_FILE" -C "$(dirname "$EIGHTLESS_DATA_DIR")" "$(basename "$EIGHTLESS_DATA_DIR")"
  tar -tzf "$BACKUP_FILE" >/dev/null
  print_pod_facts > "$FACTS_FILE"
  echo "Backed up to $BACKUP_FILE (facts in $FACTS_FILE)"
}

# Downloads sleepypod's installer and waits, so that it can be read before it runs as root.
download_installer() {
  mkdir -p "$(dirname "$INSTALLER_PATH")"
  curl -fsSL "$INSTALLER_URL" -o "$INSTALLER_PATH"
  [ -s "$INSTALLER_PATH" ] || die "the downloaded installer is empty"
  echo "Downloaded $INSTALLER_URL"
  echo "  $(wc -l < "$INSTALLER_PATH") lines, sha256 $(sha256sum "$INSTALLER_PATH" | awk '{print $1}')"
  echo "  Read it with: less $INSTALLER_PATH"
  printf 'Press Enter to run it, or Ctrl-C to stop (eightless is put back): '
  read -r _
}

# Removes what eightless added that sleepypod's installer does not know about. Run only after sleepypod installed.
remove_eightless_leftovers() {
  # The unit is missing on Pods that fell back to iptables, so a failed disable is fine.
  systemctl disable --now free-sleep-firewall.service 2>/dev/null || true
  rm -f "$SYSTEMD_DIR/free-sleep-firewall.service" "$ROOT/home/dac/dac_sock_path.txt"
  # Its script lives in the maintenance folder removed below; sleepypod keeps raw files in RAM instead.
  systemctl disable --now free-sleep-prune-raw.timer 2>/dev/null || true
  rm -f "$SYSTEMD_DIR/free-sleep-prune-raw.timer" "$SYSTEMD_DIR/free-sleep-prune-raw.service"
  rm -rf "$SYSTEMD_DIR/free-sleep-update.service.d" "$BACKUP_FOLDER/free-sleep-maintenance" \
    "$ROOT/home/dac/free-sleep-backup" "$ROOT/home/dac/free-sleep-database"
  systemctl daemon-reload

  if [ -f "$ROOT_PROFILE" ]; then
    # grep -v exits 1 when no line is left, which is not an error here.
    grep -v '^alias fs-' "$ROOT_PROFILE" > "$ROOT_PROFILE.tmp" || true
    cat "$ROOT_PROFILE.tmp" > "$ROOT_PROFILE"
    rm -f "$ROOT_PROFILE.tmp"
  fi

  # The installer removes this venv only on a later run, and only once a uv venv exists. Same condition here.
  if systemctl is-active --quiet sleepypod.service \
    && compgen -G "$ROOT/opt/sleepypod/modules/*/.venv/bin/python" >/dev/null; then
    rm -rf "$ROOT/home/dac/venv"
  fi
}

# On failure, starts eightless again unless the installer already removed it.
# shellcheck disable=SC2317,SC2329 # Invoked by the EXIT trap set in main.
restore_eightless() {
  local status=$?
  local service
  [ "$status" -ne 0 ] || return 0

  if [ ! -d "$EIGHTLESS_DIR" ]; then
    echo "Failed after the sleepypod installer removed eightless. The backup is $BACKUP_FILE" >&2
    return 0
  fi

  # Best effort: every piece should be tried even if an earlier one fails.
  for service in $STOPPED_SERVICES; do
    systemctl start "$service" || true
  done
  if [ "$FIREWALL_WAS_OPENED" = true ]; then
    sh "$EIGHTLESS_DIR/scripts/block_internet_access.sh" || true
  fi
  [ -z "$STOPPED_SERVICES" ] || echo "Eightless was started again." >&2
}

main() {
  if [ "$(id -u)" -ne 0 ] && [ -z "$ROOT" ]; then
    die "run this as root"
  fi
  { [ -d "$EIGHTLESS_DIR" ] && [ -d "$EIGHTLESS_DATA_DIR" ]; } \
    || die "eightless is not installed ($EIGHTLESS_DIR or $EIGHTLESS_DATA_DIR is missing)"
  trap restore_eightless EXIT

  heading "This Pod"
  print_pod_facts
  confirm

  heading "Stopping eightless and backing up its data"
  stop_eightless_services
  back_up_data

  # The installer purges eightless before it checks for internet access. With eightless's nft table still
  # loaded, that check fails after the data is gone, so the network is opened first.
  heading "Opening the network"
  FIREWALL_WAS_OPENED=true
  sh "$EIGHTLESS_DIR/scripts/unblock_internet_access.sh"
  curl -fsS --max-time 10 -o /dev/null https://github.com || die "github.com is unreachable"

  heading "Downloading sleepypod's installer"
  download_installer

  heading "Running sleepypod's installer (removes eightless)"
  bash "$INSTALLER_PATH" --purge-free-sleep "$@"

  heading "Removing what eightless left behind"
  remove_eightless_leftovers

  heading "Done"
  echo "Backup: $BACKUP_FILE"
  echo "Copy it off the Pod, for example: scp -P 8822 root@<pod-ip>:$BACKUP_FILE ."
  grep 'DAC socket:' "$INSTALLER_LOG" || echo "No 'DAC socket:' line in $INSTALLER_LOG; compare with the facts above."
  echo "Then check: sp-status, sp-internet-control status, and System > Dashboard in the web app."
  echo "Left in place on purpose: Volta in /home/dac/.volta and the NTP servers in /etc/systemd/timesyncd.conf*."
}

# Everything runs inside main so that bash has parsed it all before the installer deletes
# /home/dac/free-sleep, where this file lives.
main "$@"
exit
