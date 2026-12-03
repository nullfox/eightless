"""Delete the firmware's old raw sensor files (/persistent/*.RAW), which nothing else removes.

The firmware deletes a .RAW file only after uploading it to Eight Sleep. With internet access
blocked, no upload finishes and the files pile up: on a Pod 4, one ~10.7 MB file every 15 minutes,
about 1 GB a day, on the partition that also holds the database. Masking defibrillator removes the
stock cleanup that ran when the disk was full.

Keeps two days, which covers sleep analysis (the last 13 hours) and calibration (the last 6), and
deletes more, oldest first, while the partition is below 20% free. Never deletes SEQNO.RAW (the
firmware's sequence numbers) or the newest file (the one being written). Run hourly as root by
free-sleep-prune-raw.timer.
"""

import argparse
import os
from pathlib import Path
import time


RAW_FOLDER = Path('/persistent')
KEEP_SECONDS = 48 * 60 * 60
MIN_FREE_FRACTION = 0.2


def free_fraction(folder):
    """The share of the partition free to unprivileged users, as df reports it."""
    stats = os.statvfs(folder)
    return stats.f_bavail / stats.f_blocks


def raw_files(folder):
    """The raw sensor files, oldest first, without SEQNO.RAW."""
    files = [path for path in folder.glob('*.RAW') if path.name != 'SEQNO.RAW' and path.is_file()]
    return sorted(files, key=lambda path: path.stat().st_mtime)


def prune(folder, now, measure_free=free_fraction, dry_run=False):
    """Deletes files older than KEEP_SECONDS, then more while free space is below the floor."""
    deleted = []
    # The newest file is still being written.
    for path in raw_files(folder)[:-1]:
        too_old = now - path.stat().st_mtime > KEEP_SECONDS
        if not too_old and measure_free(folder) >= MIN_FREE_FRACTION:
            break
        if not dry_run:
            path.unlink()
        deleted.append(path)
    return deleted


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    # Nothing is freed in a dry run, so below the floor it lists every file but the newest.
    parser.add_argument('--dry-run', action='store_true', help='list what would be deleted')
    arguments = parser.parse_args()
    deleted = prune(RAW_FOLDER, time.time(), dry_run=arguments.dry_run)
    verb = 'Would delete' if arguments.dry_run else 'Deleted'
    for path in deleted:
        print(f'{verb} {path.name}')
    print(f'{verb} {len(deleted)} raw file(s); {free_fraction(RAW_FOLDER):.0%} of {RAW_FOLDER} free.')


if __name__ == '__main__':
    main()
