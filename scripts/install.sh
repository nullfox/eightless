#!/bin/bash
# Exit immediately on error, on undefined variables, and on error in pipelines
set -euo pipefail

# --------------------------------------------------------------------------------
# Variables
# The fork's GitHub repository.
GITHUB_REPO="nullfox/eightless"
REPO_URL="https://github.com/$GITHUB_REPO/archive/refs/heads/main.zip"
ZIP_FILE="free-sleep.zip"
# GitHub names the folder inside the zip <repository name>-<branch>.
EXTRACTED_DIR="${GITHUB_REPO#*/}-main"
REPO_DIR="/home/dac/free-sleep"
SERVER_DIR="$REPO_DIR/server"
USERNAME="dac"

# Stop both services before replacing code or touching the database. Restore them on failure too.
services_to_restore=""
restore_services() {
  for service_name in $services_to_restore; do
    systemctl start "$service_name" || true
  done
}
trap restore_services EXIT
for service_name in free-sleep-stream free-sleep; do
  if systemctl is-active --quiet "$service_name"; then
    services_to_restore="$service_name $services_to_restore"
    systemctl stop "$service_name"
  fi
done

# --------------------------------------------------------------------------------
# Download the repository, or use a local copy: INSTALL_ZIP=/absolute/path.zip installs from a zip
# made with `git archive --prefix=eightless-main/` (INSTALLATION.md), for a private repository.
if [ -n "${INSTALL_ZIP:-}" ]; then
  if [ ! -f "$INSTALL_ZIP" ]; then
    echo "INSTALL_ZIP is set but $INSTALL_ZIP does not exist." >&2
    exit 1
  fi
  echo "Unzipping the local copy $INSTALL_ZIP..."
  unzip -o -q "$INSTALL_ZIP"
else
  echo "Downloading the repository..."
  curl -L -o "$ZIP_FILE" "$REPO_URL"

  echo ""
  echo "Unzipping the repository..."
  unzip -o -q "$ZIP_FILE"
  echo "Removing the zip file..."
  rm -f "$ZIP_FILE"
fi

# Clean up existing directory and move new code into place
echo "Setting up the installation directory..."
# Check the unpacked copy before deleting the installed one: a zip made with another folder name
# would otherwise leave the Pod with no code at all.
if [ ! -f "$EXTRACTED_DIR/server/dist/server.mjs" ]; then
  echo "The archive has no $EXTRACTED_DIR/server/dist/server.mjs; keeping the installed copy." >&2
  exit 1
fi
rm -rf "$REPO_DIR"
mv "$EXTRACTED_DIR" "$REPO_DIR"


chown -R "$USERNAME":"$USERNAME" "$REPO_DIR"

# Stop the stock updater, watchdog and telemetry before the long downloads below.
sh "$REPO_DIR/scripts/block_firmware_updates.sh"

# Synchronize installed biometrics before restarting services. Old updaters also
# download this installer, so this repairs environments created before new dependencies.
if [ -x /home/dac/venv/bin/python ]; then
  sh "$REPO_DIR/scripts/install_python_packages.sh"
fi

# --------------------------------------------------------------------------------
# Install or update Volta
# - We check once. If it’s not installed, install it.
echo "Checking if Volta is installed for user '$USERNAME'..."
if [ -d "/home/$USERNAME/.volta" ]; then
  echo "Volta is already installed for user '$USERNAME'."
else
  echo "Volta is not installed. Installing for user '$USERNAME'..."
  sudo -u "$USERNAME" bash -c 'curl https://get.volta.sh | bash'
  # Ensure Volta environment variables are in the DAC user’s profile:
  if ! grep -q 'export VOLTA_HOME=' "/home/$USERNAME/.profile"; then
    # shellcheck disable=SC2016 # The profile expands $VOLTA_HOME and $PATH, not this script.
    echo -e '\nexport VOLTA_HOME="/home/dac/.volta"\nexport PATH="$VOLTA_HOME/bin:$PATH"\n' \
      >> "/home/$USERNAME/.profile"
  fi
  echo "Finished installing Volta"
  echo ""
fi


# --------------------------------------------------------------------------------
# Install (or update) Node via Volta
echo "Installing/ensuring Node 24.11.0 via Volta..."
sudo -u "$USERNAME" bash -c "source /home/$USERNAME/.profile && volta install node@24.11.0"

# --------------------------------------------------------------------------------
# Setup /persistent/free-sleep-data (migrate old configs, logs, etc.)
mkdir -p /persistent/free-sleep-data/logs/
mkdir -p /persistent/free-sleep-data/lowdb/

# Older calibrations ran as root and wrote the sensor baselines owner-only (0600); the server's
# sleep analysis reads them as dac.
for baseline in /persistent/free-sleep-data/*_cap_baseline.json; do
  if [ -e "$baseline" ]; then chmod 644 "$baseline"; fi
done

# frank.sh can be missing on a Pod 4, which sets DAC_SOCKET in the frank systemd unit instead.
SRC_FILES=("/opt/eight/bin/frank.sh" "/lib/systemd/system/frank.service")
DEST_FILE="/persistent/free-sleep-data/dac_sock_path.txt"

if [ -f "$DEST_FILE" ]; then
  echo "Destination file $DEST_FILE already exists, skipping copy."
else
  for SRC_FILE in "${SRC_FILES[@]}"; do
    if [ ! -r "$SRC_FILE" ]; then
      echo "File $SRC_FILE not found or not readable, skipping."
      continue
    fi
    echo "Found $SRC_FILE, searching for dac.sock path..."
    result=$(grep -o 'DAC_SOCKET=[^ "]*dac\.sock' "$SRC_FILE" | head -n 1 | cut -d= -f2- || true)
    if [ -n "$result" ]; then
      echo "$result" > "$DEST_FILE"
      echo "DAC socket path saved to $DEST_FILE"
      break
    fi
    echo "No dac.sock path found in $SRC_FILE."
  done
fi


# DO NOT REMOVE, OLD VERSIONS WILL LOSE settings & schedules
FILES_TO_MOVE=(
  "/home/dac/free-sleep-database/settingsDB.json:/persistent/free-sleep-data/lowdb/settingsDB.json"
  "/home/dac/free-sleep-database/schedulesDB.json:/persistent/free-sleep-data/lowdb/schedulesDB.json"
  "/home/dac/dac_sock_path.txt:/persistent/free-sleep-data/dac_sock_path.txt"
)

for entry in "${FILES_TO_MOVE[@]}"; do
  IFS=":" read -r SOURCE_FILE DESTINATION <<< "$entry"
  if [ -f "$SOURCE_FILE" ]; then
    mv "$SOURCE_FILE" "$DESTINATION"
    echo "Moved $SOURCE_FILE to $DESTINATION"
  fi
done

if [ -d /persistent/deviceinfo/ ]; then
  chown -R "$USERNAME":"$USERNAME" /persistent/deviceinfo/
fi

if [ -d /deviceinfo/ ]; then
  chown -R "$USERNAME":"$USERNAME" /deviceinfo/
fi

# Change ownership and permissions
chown -R "$USERNAME":"$USERNAME" /persistent/free-sleep-data/
chmod 770 /persistent/free-sleep-data/
chmod g+s /persistent/free-sleep-data/

# --------------------------------------------------------------------------------
# Install server dependencies
# The repository is an npm workspace with one lockfile at its root. Only the server's runtime
# dependencies are installed; everything else is bundled into server/dist/server.mjs.

BACKUP_LOCKFILE="/home/dac/free-sleep-backup/package-lock.json"
NEW_LOCKFILE="$REPO_DIR/package-lock.json"
NODE_MODULES_BACKUP="/home/dac/free-sleep-backup/node_modules"
NODE_MODULES_NEW="$REPO_DIR/node_modules"

install_server_dependencies() {
  sudo -u "$USERNAME" bash -c "cd '$REPO_DIR' && /home/$USERNAME/.volta/bin/npm ci --omit=dev --ignore-scripts --workspace @free-sleep/server"
}

echo "Reviewing npm dependencies for changes..."
if [ -f "$BACKUP_LOCKFILE" ] && [ -f "$NEW_LOCKFILE" ]; then
  BACKUP_HASH=$(sha256sum "$BACKUP_LOCKFILE" | awk '{print $1}')
  NEW_HASH=$(sha256sum "$NEW_LOCKFILE" | awk '{print $1}')

  echo "Backup hash: $BACKUP_HASH"
  echo "New hash: $NEW_HASH"

  if [ "$BACKUP_HASH" != "$NEW_HASH" ]; then
    echo "package-lock.json changed — running npm ci..."
    install_server_dependencies
  elif [ -d "$NODE_MODULES_BACKUP" ]; then
    # Copy rather than move: if this install fails, update.sh restores the backup, which still needs them.
    echo "package-lock.json unchanged — copying node_modules from backup..."
    cp -a "$NODE_MODULES_BACKUP" "$NODE_MODULES_NEW"
    chown -R "$USERNAME:$USERNAME" "$NODE_MODULES_NEW"
    echo "node_modules copied from backup."
  else
    echo "Backup node_modules not found, running npm ci instead..."
    install_server_dependencies
  fi
else
  # Includes the first update from a release that kept its lockfile in server/.
  echo "One or both package-lock.json files missing, running npm ci..."
  install_server_dependencies
fi
echo ""

# --------------------------------------------------------------------------------
# Back up the database. The server applies its migrations when it starts.

SRC="/persistent/free-sleep-data/free-sleep.db"
DEST="/persistent/free-sleep-data/free-sleep-copy.db"

if [ -f "$SRC" ]; then
  echo "Verifying and backing up the database prior to migrations..."
  python3 "$REPO_DIR/scripts/sqlite_maintenance.py" backup "$SRC" "$DEST" --checkpoint
else
  echo "Source database not found, skipping copying database."
fi

echo ""

# --------------------------------------------------------------------------------
# Create systemd service

SERVICE_FILE="/etc/systemd/system/free-sleep.service"

echo "Creating systemd service file at $SERVICE_FILE..."

cat > "$SERVICE_FILE" <<EOF
[Unit]
Description=Free Sleep Server
After=network.target

[Service]
ExecStart=/home/$USERNAME/.volta/bin/npm run start
WorkingDirectory=$SERVER_DIR
Restart=always
User=$USERNAME
Environment=NODE_ENV=production
Environment=VOLTA_HOME=/home/$USERNAME/.volta
Environment=PATH=/home/$USERNAME/.volta/bin:/usr/local/bin:/usr/bin:/bin:/usr/local/sbin:/usr/sbin:/sbin

[Install]
WantedBy=multi-user.target
EOF

echo "Reloading systemd daemon and enabling the service..."
systemctl daemon-reload
systemctl enable free-sleep.service

echo "Starting free-sleep.service..."
systemctl start free-sleep.service

# Recover an enabled streamer even if it was already failing before the update.
if systemctl is-enabled --quiet free-sleep-stream.service; then
  systemctl reset-failed free-sleep-stream.service
  systemctl restart free-sleep-stream.service
fi

echo "Checking free-sleep service status..."
systemctl status free-sleep.service --no-pager || true
echo ""

# -----------------------------------------------------------------------------------------------------
# Create systemd service for updating

UPDATE_SERVICE_FILE="/etc/systemd/system/free-sleep-update.service"
echo "Creating systemd service file at $UPDATE_SERVICE_FILE..."

cat > "$UPDATE_SERVICE_FILE" <<EOF
[Unit]
Description=Free Sleep Updater
After=free-sleep.service

[Service]
Type=oneshot
ExecStart=/home/dac/free-sleep/scripts/update_service.sh
User=root
Group=root
KillMode=process
# Also capture logs at the unit level (append so your file grows)
StandardOutput=append:/persistent/free-sleep-data/logs/free-sleep-update.log
StandardError=append:/persistent/free-sleep-data/logs/free-sleep-update.log

EOF
# --------------------------------------------------------------------------------
# Graceful device time update (optional)

echo "Attempting to update device time from Google..."
# If the curl fails or is blocked, skip with a warning but don't fail the entire script
if date_string="$(curl -s --head http://google.com | grep '^Date: ' | sed 's/Date: //g')" && [ -n "$date_string" ]; then
  date -s "$date_string" || echo "WARNING: Unable to update system time"
else
  echo -e "\033[0;33mWARNING: Unable to retrieve date from Google... Skipping time update.\033[0m"
fi

echo ""
# --------------------------------------------------------------------------------
# Setup passwordless sudo scripts for dac user

SUDOERS_FILE="/etc/sudoers.d/$USERNAME"
echo "Setting up sudoers rules..."
# Reboot
SUDOERS_RULE="$USERNAME ALL=(ALL) NOPASSWD: /sbin/reboot"
if sudo grep -Fxq "$SUDOERS_RULE" "$SUDOERS_FILE" 2>/dev/null; then
  echo "Rule for '$USERNAME' reboot permissions already exists."
else
  echo "$SUDOERS_RULE" | sudo tee "$SUDOERS_FILE" > /dev/null
  sudo chmod 440 "$SUDOERS_FILE"
  echo "Passwordless permission for reboots granted to '$USERNAME'."
fi

# Updates
SUDOERS_UPDATE_RULE="$USERNAME ALL=(root) NOPASSWD: /bin/systemctl start free-sleep-update.service --no-block"
if sudo grep -Fxq "$SUDOERS_UPDATE_RULE" "$SUDOERS_FILE" 2>/dev/null; then
  echo "Rule for '$USERNAME' update permissions already exists."
else
  echo "$SUDOERS_UPDATE_RULE" | sudo tee -a "$SUDOERS_FILE" >> /dev/null
  sudo chmod 440 "$SUDOERS_FILE"
  echo "Passwordless permission for updates granted to '$USERNAME'."
fi
chmod 755 /home/dac/free-sleep/scripts/update_service.sh

# Keep the update guard outside the downloaded checkout, including across older installers.
MAINTENANCE_DIR="/persistent/free-sleep-maintenance"
mkdir -p "$MAINTENANCE_DIR" /etc/systemd/system/free-sleep-update.service.d
cp "$REPO_DIR/scripts/update_service.sh" "$MAINTENANCE_DIR/update_service.sh"
cp "$REPO_DIR/scripts/sqlite_maintenance.py" "$MAINTENANCE_DIR/sqlite_maintenance.py"
chown -R root:root "$MAINTENANCE_DIR"
chmod 755 "$MAINTENANCE_DIR" "$MAINTENANCE_DIR/update_service.sh"
chmod 644 "$MAINTENANCE_DIR/sqlite_maintenance.py"
cat > /etc/systemd/system/free-sleep-update.service.d/sqlite-maintenance.conf <<EOF
[Service]
ExecStart=
ExecStart=$MAINTENANCE_DIR/update_service.sh
EOF
systemctl daemon-reload

# Delete old raw sensor files hourly; with internet blocked the firmware never does (see
# prune_raw_files.py). Root runs its own copy in the maintenance folder, never a file dac can change.
cp "$REPO_DIR/scripts/prune_raw_files.py" "$MAINTENANCE_DIR/prune_raw_files.py"
chown root:root "$MAINTENANCE_DIR/prune_raw_files.py"
chmod 644 "$MAINTENANCE_DIR/prune_raw_files.py"
cat > /etc/systemd/system/free-sleep-prune-raw.service <<EOF
[Unit]
Description=Delete old raw sensor files from /persistent

[Service]
Type=oneshot
ExecStart=/usr/bin/python3 $MAINTENANCE_DIR/prune_raw_files.py
Nice=19
IOSchedulingClass=idle
EOF
cat > /etc/systemd/system/free-sleep-prune-raw.timer <<EOF
[Unit]
Description=Delete old raw sensor files from /persistent every hour

[Timer]
OnBootSec=10min
OnUnitActiveSec=1h

[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now free-sleep-prune-raw.timer


# Biometrics enablement
SUDOERS_BIOMETRICS_RULE="$USERNAME ALL=(ALL) NOPASSWD: /bin/sh /home/dac/free-sleep/scripts/enable_biometrics.sh"
if sudo grep -Fxq "$SUDOERS_BIOMETRICS_RULE" "$SUDOERS_FILE" 2>/dev/null; then
  echo "Rule for '$USERNAME' biometrics permissions already exists."
else
  echo "$SUDOERS_BIOMETRICS_RULE" | sudo tee -a "$SUDOERS_FILE" >> /dev/null
  sudo chmod 440 "$SUDOERS_FILE"
  echo "Passwordless permission for biometrics granted to '$USERNAME'."
fi

echo ""

sh /home/dac/free-sleep/scripts/add_shortcuts.sh

# --------------------------------------------------------------------------------
# Wait for the server to report healthy. It migrates the database on start, so this is the
# migration check too. A non-zero exit makes update.sh restore the previous release.
# Counted attempts, not a clock deadline: the time update above or NTP can move the clock.
echo "Waiting up to 90 seconds for the server to report healthy..."
health_attempts=0
until curl -fs --max-time 5 -o /dev/null http://127.0.0.1:3000/api/health; do
  health_attempts=$((health_attempts + 1))
  if [ "$health_attempts" -ge 45 ]; then
    echo -e "\033[0;31mERROR: The server did not report healthy within 90 seconds.\033[0m"
    curl -s --max-time 5 http://127.0.0.1:3000/api/health || true
    echo ""
    journalctl -u free-sleep -n 30 --no-pager --output=cat || true
    # Stop the new code so that a restored release starts in its place.
    systemctl stop free-sleep free-sleep-stream || true
    echo -e "\033[33mThe database from before this install was saved to $DEST\033[0m"
    exit 1
  fi
  sleep 2
done
echo "The server reports healthy."
echo ""

# --------------------------------------------------------------------------------
# Finish
echo "This is your dac.sock path (if it doesn't end in dac.sock, contact support):"
cat /persistent/free-sleep-data/dac_sock_path.txt 2>/dev/null || echo "No dac.sock path found."

echo -e "\033[0;32mInstallation complete! The Free Sleep server is running and will start automatically on boot.\033[0m"
echo -e "\033[0;32mSee logs with: journalctl -u free-sleep --no-pager --output=cat\033[0m"
