import { DAYS_OF_WEEK, TIME_PATTERN } from '../constants.ts';
import type { DayOfWeek, Time } from '../schemas/schedules.ts';

// Times before power-on belong to the following day, including after noon.
export function getDayIndexForSchedule(
  scheduleDay: DayOfWeek,
  time: Time,
  powerOnTime: Time,
): number {
  const dayIndex = DAYS_OF_WEEK.indexOf(scheduleDay);
  return time < powerOnTime ? (dayIndex + 1) % DAYS_OF_WEEK.length : dayIndex;
}

// Distinct wall-clock times define a span under 24 hours, including overnight schedules.
export function isPowerScheduleDurationValid(powerOn: string, powerOff: string): boolean {
  return TIME_PATTERN.test(powerOn) && TIME_PATTERN.test(powerOff) && powerOn !== powerOff;
}
