#!/bin/bash

print_yellow() {
  echo -e "\033[0;33m$1\033[0m"
}


print_yellow "WARNING: This will permanently delete the Free Sleep database (/persistent/free-sleep-data/free-sleep.db)!"
print_yellow "It holds all biometric data, and now also the settings and schedules."
print_yellow "The server recreates the database when it starts. If lowdb/settingsDB.json and schedulesDB.json"
print_yellow "still exist, it imports them again, so settings and schedules go back to what they were in those files."
read -r -p "Are you sure you want to continue? (y/N): " confirm


if [[ "$confirm" =~ ^[Yy]$ ]]; then
  systemctl stop free-sleep free-sleep-stream
  rm -f /persistent/free-sleep-data/free-sleep.db-shm \
        /persistent/free-sleep-data/free-sleep.db-wal \
        /persistent/free-sleep-data/free-sleep.db-journal \
        /persistent/free-sleep-data/free-sleep.db

  # The server creates the new database when it starts (migrations). Start the streamer only after
  # that, because Python inserts rows but never creates tables.
  systemctl start free-sleep
  echo "Waiting up to 90 seconds for the server to create the database..."
  health_attempts=0
  until curl -fs --max-time 5 -o /dev/null http://127.0.0.1:3000/api/health; do
    health_attempts=$((health_attempts + 1))
    if [ "$health_attempts" -ge 45 ]; then
      echo -e "\033[0;31mThe server did not report healthy; free-sleep-stream was not started. See: journalctl -u free-sleep\033[0m"
      exit 1
    fi
    sleep 2
  done
  systemctl start free-sleep-stream
  echo "Database recreated."
else
    echo "Cancelled"
fi
