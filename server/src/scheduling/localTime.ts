// Wall-clock times in the Pod's time zone -> instants, with the DST rules of HANDOFF.md 7.2:
// a time that does not exist (spring forward) fires at the first valid instant after the gap; a
// time that occurs twice (fall back) fires once, at the first occurrence.
import { DateTime } from 'luxon';

export type LocalDate = { year: number; month: number; day: number };

const WALL_FORMAT = "yyyy-MM-dd'T'HH:mm";

/** Epoch seconds for `time` (HH:mm) on `date` in `zone`. */
export function localInstant(date: LocalDate, time: string, zone: string): number {
  const [hour, minute] = time.split(':').map(Number);
  if (hour === undefined || minute === undefined) throw new Error(`Invalid time ${time}`);
  const wall = DateTime.fromObject({ ...date, hour, minute }, { zone: 'utc' });
  const wallKey = wall.toFormat(WALL_FORMAT);
  const naiveSeconds = wall.toSeconds();

  // Each offset in effect around this day gives one candidate instant for the wall time.
  const offsets = new Set(
    [-36, 0, 36].map((hours) => DateTime.fromSeconds(naiveSeconds + hours * 3600, { zone }).offset),
  );
  const candidates = [...offsets]
    .map((offsetMinutes) => naiveSeconds - offsetMinutes * 60)
    .sort((first, second) => first - second);
  const matching = candidates.filter(
    (seconds) => DateTime.fromSeconds(seconds, { zone }).toFormat(WALL_FORMAT) === wallKey,
  );
  const earliest = matching[0];
  if (earliest !== undefined) return earliest;

  // In a gap: the first instant whose local time is at or past the wall time (the transition).
  let low = candidates[0] ?? naiveSeconds;
  let high = candidates[candidates.length - 1] ?? naiveSeconds;
  while (high - low > 60) {
    const middle = low + Math.floor((high - low) / 120) * 60;
    if (DateTime.fromSeconds(middle, { zone }).toFormat(WALL_FORMAT) >= wallKey) high = middle;
    else low = middle;
  }
  return high;
}

/** The local calendar date of an instant. */
export function localDateOf(seconds: number, zone: string): LocalDate {
  const local = DateTime.fromSeconds(seconds, { zone });
  return { year: local.year, month: local.month, day: local.day };
}

export function addDays(date: LocalDate, days: number): LocalDate {
  const shifted = DateTime.fromObject(date, { zone: 'utc' }).plus({ days });
  return { year: shifted.year, month: shifted.month, day: shifted.day };
}

export function formatLocalDate(date: LocalDate): string {
  return DateTime.fromObject(date, { zone: 'utc' }).toFormat('yyyy-MM-dd');
}

/** 0 = Sunday ... 6 = Saturday, matching DAYS_OF_WEEK. */
export function weekdayIndex(date: LocalDate): number {
  return DateTime.fromObject(date, { zone: 'utc' }).weekday % 7;
}
