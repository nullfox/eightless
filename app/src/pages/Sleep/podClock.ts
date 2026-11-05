// Wall-clock math in the Pod's time zone for the sleep views: hour of day, the night a time
// belongs to, and the `datetime-local` strings the edit dialog reads and writes.
import { formatDate } from '@/lib/time';

const HOUR = 3600;

type WallClock = { year: number; month: number; day: number; hour: number; minute: number };

function wallClock(epochSeconds: number, timeZone: string): WallClock {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  }).formatToParts(epochSeconds * 1000);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((entry) => entry.type === type)?.value);
  return {
    year: part('year'),
    month: part('month'),
    day: part('day'),
    hour: part('hour'),
    minute: part('minute'),
  };
}

/** 1:30 AM is 1.5. */
export function hourOfDay(epochSeconds: number, timeZone: string): number {
  const { hour, minute } = wallClock(epochSeconds, timeZone);
  return hour + minute / 60;
}

/** The night a time belongs to: before 6 AM counts as the previous evening (as the old chart did). */
const nightOf = (epochSeconds: number, timeZone: string) =>
  hourOfDay(epochSeconds, timeZone) < 6 ? epochSeconds - 6 * HOUR : epochSeconds;

/** The night's weekday: 2 AM on Tuesday is Monday night. */
export function nightWeekday(
  epochSeconds: number,
  timeZone: string,
  weekday: 'short' | 'long',
): string {
  return new Intl.DateTimeFormat(undefined, { timeZone, weekday }).format(
    nightOf(epochSeconds, timeZone) * 1000,
  );
}

/** The night's date, "Mon, Nov 2" for 2 AM on Tuesday the 3rd. */
export function nightDate(epochSeconds: number, timeZone: string): string {
  return formatDate(nightOf(epochSeconds, timeZone), timeZone);
}

const pad = (value: number) => String(value).padStart(2, '0');

/** `YYYY-MM-DDTHH:mm` in the Pod's zone, for an `<input type="datetime-local">`. */
export function toWallClockInput(epochSeconds: number, timeZone: string): string {
  const { year, month, day, hour, minute } = wallClock(epochSeconds, timeZone);
  return `${String(year)}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}`;
}

/**
 * Epoch seconds for a `YYYY-MM-DDTHH:mm` wall time in the Pod's zone, or undefined when the text
 * is not one or the time does not exist there (skipped by a DST change). An ambiguous time (the
 * hour repeated when clocks go back) resolves to the earlier instant.
 */
export function fromWallClockInput(text: string, timeZone: string): number | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(text);
  if (!match) return undefined;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  if (
    year === undefined ||
    month === undefined ||
    day === undefined ||
    hour === undefined ||
    minute === undefined
  )
    return undefined;
  const asUtc = Date.UTC(year, month - 1, day, hour, minute) / 1000;
  // Try the offsets in force a day either side of the target; one of them is the right one.
  const offsets = [asUtc - 24 * HOUR, asUtc + 24 * HOUR].map((probe) => {
    const local = wallClock(probe, timeZone);
    return (
      Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute) / 1000 - probe
    );
  });
  const candidates = [...new Set(offsets)]
    .map((offset) => asUtc - offset)
    .filter((candidate) => toWallClockInput(candidate, timeZone) === text)
    .sort((first, second) => first - second);
  return candidates[0];
}
