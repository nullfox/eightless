import {
  DAYS_OF_WEEK,
  type DailySchedule,
  type Schedules,
  type Settings,
} from '@free-sleep/shared';
import { DateTime } from 'luxon';
import { defaultSchedules, defaultSettings } from '../../src/db/defaults.ts';

export const ZONE = 'America/Los_Angeles';

/** Epoch seconds for a wall time in the test zone, e.g. utcOf('2026-11-02T21:30'). */
export const localSeconds = (wall: string, zone = ZONE) =>
  DateTime.fromISO(wall, { zone }).toSeconds();

export function night(overrides: Partial<DailySchedule> = {}): DailySchedule {
  return {
    temperatures: { '22:00': 78, '02:30': 74, '06:45': 84 },
    power: { on: '21:30', off: '07:30', enabled: true, onTemperature: 80 },
    alarm: {
      time: '07:00',
      vibrationIntensity: 80,
      vibrationPattern: 'double',
      duration: 30,
      enabled: true,
      alarmTemperature: 86,
    },
    ...overrides,
  };
}

/** Left side runs `night()` every day; right side is the default (power and alarm off). */
export function scheduleWeek(day: DailySchedule = night()): Schedules {
  const schedules = defaultSchedules();
  for (const weekday of DAYS_OF_WEEK) schedules.left[weekday] = structuredClone(day);
  return schedules;
}

export function settingsIn(zone = ZONE): Settings {
  const settings = defaultSettings('user');
  return { ...settings, timeZone: zone === 'UTC' ? 'UTC' : 'America/Los_Angeles' };
}
