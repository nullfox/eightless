#!/bin/bash

# Optional: Exit immediately on error
set -e

# Name of the backup folder with a timestamp
print_json_if_exists() {
  local file_path="$1"

  if [ -f "$file_path" ]; then
    python3 -m json.tool "$file_path" \
      | sed 's/^/      /' \
      | sed $'s/^/\033[0;90m/' \
      | sed $'s/$/\033[0m/'
  else
    echo "File not found: $file_path ❌"
  fi
}
print_json_if_exists "/home/dac/free-sleep/server/src/serverInfo.json" "Server info"

# The fork's GitHub repository.
GITHUB_REPO="nullfox/eightless"
BACKUP_PATH="/home/dac/free-sleep-backup"
APP_DIR="/home/dac/free-sleep"

# Keep biometrics stopped through the downloaded installer, including older installers.
services_to_restore=""
restore_services() {
  for service_name in $services_to_restore; do
    systemctl start "$service_name" || true
  done
}

# Blocks internet access again with whichever copy of the scripts is in place: mid-update, the
# installed release may have been moved to the backup folder.
internet_open=false
reblock_internet() {
  for scripts_dir in "$APP_DIR/scripts" "$BACKUP_PATH/scripts"; do
    if [ -f "$scripts_dir/block_internet_access.sh" ]; then
      sh "$scripts_dir/block_internet_access.sh"
      internet_open=false
      return
    fi
  done
  echo "No block_internet_access.sh found; internet access is still open." >&2
  return 1
}

# set -e can stop the script anywhere, so a failure after the unblock below must not leave the Pod
# online, nor the server disabled at boot.
server_disabled=false
on_exit() {
  if [ "$internet_open" = true ]; then
    reblock_internet || true
  fi
  if [ "$server_disabled" = true ]; then
    systemctl enable free-sleep || true
  fi
  restore_services
}
trap on_exit EXIT
for service_name in free-sleep-stream free-sleep; do
  if systemctl is-active --quiet "$service_name"; then
    services_to_restore="$service_name $services_to_restore"
    systemctl stop "$service_name"
  fi
done

if [ -f /persistent/free-sleep-data/free-sleep.db ]; then
  python3 "$APP_DIR/scripts/sqlite_maintenance.py" backup \
    /persistent/free-sleep-data/free-sleep.db \
    /persistent/free-sleep-data/free-sleep-copy.db --checkpoint
fi

# Mask the stock firmware updater before the Pod can reach Eight Sleep. Before the disable below,
# so a failure here leaves free-sleep starting on boot.
sh /home/dac/free-sleep/scripts/block_firmware_updates.sh

server_disabled=true
systemctl disable free-sleep

# Unblock internet first
internet_open=true
sh /home/dac/free-sleep/scripts/unblock_internet_access.sh

# If a free-sleep folder exists, back it up
if [ -d /home/dac/free-sleep ]; then
  echo "Backing up current free-sleep to $BACKUP_PATH"
  mv /home/dac/free-sleep $BACKUP_PATH
fi

echo "Attempting to reinstall free-sleep..."
# install.sh exits non-zero unless the new server answers GET /api/health with 200 within 90 seconds
# (it migrates the database on start), so a release that cannot start is rolled back here too.
update_succeeded=false
# Check the download separately: running an empty script after a failed curl exits successfully.
if installer_source=$(curl -fsSL "https://raw.githubusercontent.com/$GITHUB_REPO/main/scripts/install.sh") \
  && [ -n "$installer_source" ] \
  && /bin/bash -c "$installer_source" \
  && [ -d "$APP_DIR" ]; then
  echo "Reinstall successful."
  update_succeeded=true
  rm -rf "$BACKUP_PATH"
else
  echo "Reinstall failed. Restoring from backup..."
  rm -rf /home/dac/free-sleep
  mv "$BACKUP_PATH" /home/dac/free-sleep
fi

systemctl enable free-sleep || true
server_disabled=false
systemctl start free-sleep || true

# Block internet access again
reblock_internet
if [ "$update_succeeded" != true ]; then
  echo "Update failed; the previous installation was restored." >&2
  exit 1
fi
echo -e "\033[0;32mUpdate completed successfully!\033[0m"
echo -e "\033[0;32mRestart your pod with 'reboot -h now'\033[0m"
