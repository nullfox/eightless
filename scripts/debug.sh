#!/bin/bash

# ---------------------------------------------
# Color helper functions
# ---------------------------------------------
print_red() {
  echo -e "\033[0;31m$1\033[0m"
}

print_yellow() {
  echo -e "\033[0;33m$1\033[0m"
}

print_green() {
  echo -e "\033[0;32m$1\033[0m"
}

print_grey() {
  local text="$1"
  echo -e "\033[0;90m${text}\033[0m"
}

echo "-----------------------------------------------------------------------------------------------------"
echo "DEBUG REPORT $(date '+%Y-%m-%d %H:%M:%S') UTC"

log_if_exists() {
  local file_path="$1"
  local label="$2"

  if [ -f "$file_path" ]; then
    local content
    content=$(cat "$file_path")
    printf '%s: %s\n' "$label" "$content"
  else
    printf '%s: Not found (%s)\n' "$label" "$file_path"
  fi
}

check_service_status() {
  local service_name="$1"

  if systemctl is-active --quiet "$service_name"; then
    print_green "  - $service_name is running ✅"
  else
    print_red "  - $service_name is NOT running ❌ — showing last 20 log lines:"
    journalctl -u "$service_name" -n 20 --no-pager --output=cat \
      | sed 's/^/      /' \
      | while IFS= read -r line; do
          print_grey "$line"
        done
    echo ""
  fi
}

check_free_sleep_install() {
  local base_dir="/home/dac/free-sleep"
  # npm workspaces install the server's dependencies at the repository root.
  local node_modules_dir="$base_dir/node_modules"

  if [ ! -d "$base_dir" ]; then
    print_red "  - $base_dir does not exist. ❌"
    return 1
  fi

  if [ ! -d "$node_modules_dir" ] || [ -z "$(ls -A "$node_modules_dir" 2>/dev/null)" ]; then
    print_red "  - Node modules missing in $node_modules_dir. ❌"
    return 1
  fi

  print_green "  - Free Sleep installation looks valid. ✅"
}

print_json_if_exists() {
  local file_path="$1"
  local label="$2"

  if [ -f "$file_path" ]; then
    print_green "- $file_path"
    python3 -m json.tool "$file_path" \
      | sed 's/^/      /' \
      | sed $'s/^/\033[0;90m/' \
      | sed $'s/$/\033[0m/'
  else
    print_red "File not found: $file_path ❌"
  fi
}


check_local_server() {
  local base_url="http://localhost:3000"
  local device_status_url="$base_url/api/deviceStatus"
  local health_url="$base_url/api/health"

  # Try to reach the base URL with a short timeout
  if curl -fs --connect-timeout 3 "$base_url" > /dev/null 2>&1; then
    print_green "  - Server reachable at $base_url ✅"
    print_green "  - Fetching $device_status_url ..."
    # Print and indent JSON nicely if python3 is available
    if command -v python3 >/dev/null 2>&1; then
      curl -fs "$device_status_url" | python3 -m json.tool | sed 's/^/      /' | sed 's/^/\x1b[0;90m/' | sed 's/$/\x1b[0m/'
    else
      curl -fs "$device_status_url" | sed 's/^/      /' | sed 's/^/\x1b[0;90m/' | sed 's/$/\x1b[0m/'
    fi

    print_green "  - Fetching $health_url ..."
    # No -f: the body explains a 503 (status "failed"), so print it whatever the status code.
    local health_body
    health_body=$(curl -s -w '\nHTTP %{http_code}' "$health_url")
    printf '%s\n' "$health_body" | sed 's/^/      /' | sed 's/^/\x1b[0;90m/' | sed 's/$/\x1b[0m/'
  else
    print_red "  - Server not reachable at $base_url ❌"
  fi
}

# Prints the row count of every table in the database. Uses python3's sqlite3 module because the
# sqlite3 command-line tool may not be installed on the Pod. Opens the file read-only.
print_database_row_counts() {
  local database_path="/persistent/free-sleep-data/free-sleep.db"

  if [ ! -f "$database_path" ]; then
    print_red "  - $database_path not found ❌"
    return
  fi
  print_green "  - $database_path"
  python3 - "$database_path" <<'EOF' 2>&1 | sed 's/^/      /' | sed 's/^/\x1b[0;90m/' | sed 's/$/\x1b[0m/'
import sqlite3
import sys

connection = sqlite3.connect('file:%s?mode=ro' % sys.argv[1], uri=True)
tables = [row[0] for row in connection.execute(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
for table in tables:
    count = connection.execute('SELECT COUNT(*) FROM "%s"' % table.replace('"', '""')).fetchone()[0]
    print('%s: %d rows' % (table, count))
EOF
}


tail_if_exists() {
  local file_path="$1"
  local label="$2"

  if [ -f "$file_path" ]; then
    local content
    content=$(cat "$file_path")
    printf '%s: %s' "$label" "$content"
  else
    printf '%s: Not found (%s)' "$label" "$file_path"
  fi
}


log_if_exists "/etc/rat_version" "OS Version"
free -h | awk '/Mem:/ {printf "Memory: %s, Available: %s\n", $2, $7}'
df -h | sed $'s/^/\033[0;90m/' | sed $'s/$/\033[0m/'
echo ""
print_grey "Time & Date"
timedatectl 2>&1 | while IFS= read -r line; do
  print_grey "      $line"
done

echo ""
print_grey "DNS info - /etc/resolv.conf"
if [ -f /etc/resolv.conf ]; then
  while IFS= read -r line; do
    print_grey "      $line"
  done < /etc/resolv.conf
else
  print_grey "      (file not found)"
fi

printf "\n\nSystem Services\n"

check_service_status "free-sleep"
check_service_status "free-sleep-stream"
check_service_status "capybara"
check_service_status "frank"
check_service_status "systemd-timesyncd"

printf "\n\nStock firmware updates\n"
sh /home/dac/free-sleep/scripts/block_firmware_updates.sh status

printf "\n\nFree Sleep Status\n"
print_json_if_exists "/home/dac/free-sleep/server/src/serverInfo.json" "Server info"
check_free_sleep_install
check_local_server
printf "\n\nDatabase\n"
print_database_row_counts

echo "--------------------------------------------- END REPORT ---------------------------------------------"

