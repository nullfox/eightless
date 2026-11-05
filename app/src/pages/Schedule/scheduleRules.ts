// Pure rules the Schedule page needs: night order of steps, validation, dirty checks and the night strip.
import {
  DAYS_OF_WEEK,
  isPowerScheduleDurationValid,
  type DailySchedule,
  type DayOfWeek,
  type Schedules,
  type Side,
} from '@free-sleep/shared';

const MINUTES_PER_DAY = 24 * 60;
const SIDES_SHOWN: readonly Side[] = ['left', 'right'];

export function minutesOf(time: string): number {
  const [hours = Number.NaN, minutes = Number.NaN] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function timeOf(minutes: number): string {
  const wrapped = ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hours = String(Math.floor(wrapped / 60)).padStart(2, '0');
  return `${hours}:${String(wrapped % 60).padStart(2, '0')}`;
}

/** Minutes from power-on to `time`; times before power-on are the next morning (as the planner). */
export function minutesAfterPowerOn(time: string, powerOn: string): number {
  return (minutesOf(time) - minutesOf(powerOn) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

/** Temperature steps in the order they run through the night. */
export function nightOrder(schedule: DailySchedule): [string, number][] {
  const { on } = schedule.power;
  return Object.entries(schedule.temperatures).sort(
    ([first], [second]) => minutesAfterPowerOn(first, on) - minutesAfterPowerOn(second, on),
  );
}

export function isWithinPowerWindow(time: string, power: DailySchedule['power']): boolean {
  return minutesAfterPowerOn(time, power.on) <= minutesAfterPowerOn(power.off, power.on);
}

/** A new step an hour after the last one (or after power-on), at 70 °F as before. */
export function nextStep(schedule: DailySchedule): { time: string; temperatureF: number } {
  const last = nightOrder(schedule).at(-1)?.[0] ?? schedule.power.on;
  return { time: timeOf(minutesOf(last) + 60), temperatureF: 70 };
}

/** JSON with sorted keys, so documents that differ only in key order compare equal. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([first], [second]) => first.localeCompare(second))
      .map(([key, entry]) => [key, canonical(entry)]),
  );
}

export function sameContent(first: unknown, second: unknown): boolean {
  return JSON.stringify(canonical(first)) === JSON.stringify(canonical(second));
}

export type ScheduleIssue = {
  side: Side;
  day: DayOfWeek;
  field: 'power' | 'alarm';
  message: string;
};

/**
 * What blocks saving. Equal power on/off times anywhere (the server rejects them). The alarm must
 * ring before power-off, checked only on days the user changed, as the old page only checked on edit.
 */
export function scheduleIssues(draft: Schedules, saved: Schedules): ScheduleIssue[] {
  const issues: ScheduleIssue[] = [];
  for (const side of SIDES_SHOWN) {
    for (const day of DAYS_OF_WEEK) {
      const schedule = draft[side][day];
      const { power, alarm } = schedule;
      if (!isPowerScheduleDurationValid(power.on, power.off)) {
        issues.push({
          side,
          day,
          field: 'power',
          message: 'Power on and off must be different times.',
        });
      } else if (
        power.enabled &&
        alarm.enabled &&
        !sameContent(schedule, saved[side][day]) &&
        !(minutesAfterPowerOn(alarm.time, power.on) < minutesAfterPowerOn(power.off, power.on))
      ) {
        issues.push({ side, day, field: 'alarm', message: 'The alarm must be before power off.' });
      }
    }
  }
  return issues;
}

/** The night in progress or coming up: before noon it is still last night's schedule (as before). */
export function tonightDay(epochMs: number, timeZone: string): DayOfWeek {
  const name = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long' })
    .format(epochMs - 12 * 3600 * 1000)
    .toLowerCase();
  const day = DAYS_OF_WEEK.find((candidate) => candidate === name);
  if (day === undefined) throw new Error(`Unexpected weekday ${name}`);
  return day;
}

export type NightBlock = {
  /** When this target starts (`HH:mm`). */
  time: string;
  temperatureF: number;
  minutes: number;
  /** Share of the night, 0-100. */
  percent: number;
};

/**
 * The night from power-on to power-off as one block per target temperature, in order. A step at
 * power-on replaces the start temperature; steps at or after power-off never run and are left out.
 */
export function nightBlocks(schedule: DailySchedule): NightBlock[] {
  const { power } = schedule;
  const end = minutesAfterPowerOn(power.off, power.on);
  if (end === 0) return [];
  const starts = [{ minute: 0, time: power.on, temperatureF: power.onTemperature }];
  for (const [time, temperatureF] of nightOrder(schedule)) {
    const minute = minutesAfterPowerOn(time, power.on);
    if (minute >= end) continue;
    if (minute === 0) starts[0] = { minute, time, temperatureF };
    else starts.push({ minute, time, temperatureF });
  }
  return starts.map(({ minute, time, temperatureF }, index) => {
    const minutes = (starts[index + 1]?.minute ?? end) - minute;
    return { time, temperatureF, minutes, percent: (minutes / end) * 100 };
  });
}
