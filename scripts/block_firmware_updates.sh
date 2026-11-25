#!/bin/sh
# Keeps the stock Eight Sleep firmware from updating the Pod, rebooting it, or shipping its logs.
# install.sh and update.sh run it on every install and update, update.sh before it opens internet
# access. INSTALLATION.md step 11 masks the same units by hand; this puts them back if that was
# skipped or undone. It only masks, so running it again changes nothing.
#
#   block_firmware_updates.sh          disable, stop and mask the units below
#   block_firmware_updates.sh status   show each unit's state and whether the boot slot is confirmed
#
# swupdate is the OTA updater: an Eight Sleep update replaces the OS, removing root access and
# eightless. defibrillator and eight-kernel reboot a Pod that cannot reach the internet. vector and
# telegraf ship the journal and metrics to Eight Sleep. dac is the stock app; eightless serves
# dac.sock in its place. Never add frank or capybara here: they drive the hardware.
# The socket comes first, so socket activation cannot restart swupdate once it is stopped.
set -eu

STOCK_UNITS="swupdate.socket swupdate.service swupdate-progress.service defibrillator.service eight-kernel.service vector.service telegraf.service dac.service"

unit_state() {
  systemctl is-enabled "$1" 2>/dev/null || true
}

mask_stock_units() {
  for unit in $STOCK_UNITS; do
    case "$(unit_state "$unit")" in
      '' | not-found) ;;
      masked | masked-runtime)
        # Masked by hand without a stop: it keeps running until the next reboot.
        if systemctl is-active --quiet "$unit"; then
          systemctl stop "$unit"
        fi
        ;;
      *)
        echo "Disabling and masking stock service $unit..."
        systemctl disable --now "$unit"
        systemctl mask "$unit"
        ;;
    esac
  done
}

# U-Boot counts down each boot of a slot that was never confirmed, then boots the other slot. That
# slot is stock, so it would install Eight Sleep's update over this one. Read-only: confirming a
# slot writes the U-Boot environment, which is left to the owner.
print_boot_slot() {
  running=$(grep -o 'rootfs_[ab]' /proc/cmdline 2>/dev/null | head -n 1 || true)
  if [ -z "$running" ]; then
    echo "Boot slot: not an A/B layout (no rootfs_a or rootfs_b in /proc/cmdline)"
    return
  fi
  if ! command -v fw_printenv >/dev/null 2>&1; then
    echo "Boot slot: $running (fw_printenv not available, U-Boot state unknown)"
    return
  fi
  slot=${running#rootfs_}
  current=$(fw_printenv -n current_slot 2>/dev/null || true)
  success=$(fw_printenv -n "boot_${slot}_success" 2>/dev/null || true)
  retry=$(fw_printenv -n "retry_boot_${slot}" 2>/dev/null || true)
  echo "Boot slot: $running (current_slot=${current:-?} boot_${slot}_success=${success:-?} retry_boot_${slot}=${retry:-?})"
  if [ -n "$current" ] && [ "$current" != "$slot" ]; then
    echo "WARNING: U-Boot boots rootfs_$current next, and that slot runs the stock firmware."
  elif [ "$success" = 0 ]; then
    echo "WARNING: this slot is unconfirmed. U-Boot switches to the stock slot after ${retry:-?} more boot(s)."
    echo "         Confirm it with: fw_setenv boot_${slot}_success 1 && fw_setenv retry_boot_${slot} 5"
  fi
}

print_status() {
  for unit in $STOCK_UNITS; do
    state=$(unit_state "$unit")
    case "$state" in
      '' | not-found) description="not installed" ;;
      masked | masked-runtime) description="masked" ;;
      *) description="NOT masked ($state)" ;;
    esac
    if systemctl is-active --quiet "$unit"; then
      description="$description, running"
    fi
    printf '  %-28s %s\n' "$unit" "$description"
  done
  print_boot_slot
}

case "${1:-}" in
  '') mask_stock_units ;;
  status) print_status ;;
  *)
    echo "Usage: $0 [status]" >&2
    exit 1
    ;;
esac
