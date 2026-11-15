// What a brand-new install starts with. Ported from the old server's LowDB defaults
// (upstream e517213, server/src/db/{settings,schedules,services}.ts).
import type { DailySchedule, Schedules, Settings, SideSettings } from '@free-sleep/shared';
import type { FeatureFlags } from './repositories/featureFlags.ts';

function defaultSideSettings(name: string): SideSettings {
  return {
    name,
    awayMode: false,
    scheduleOverrides: {
      temperatureSchedules: { disabled: false, expiresAt: '' },
      alarm: { disabled: false, timeOverride: '', expiresAt: '' },
    },
    taps: {
      doubleTap: { type: 'temperature', change: 'decrement', amount: 1 },
      tripleTap: { type: 'temperature', change: 'increment', amount: 1 },
      quadTap: {
        type: 'alarm',
        behavior: 'dismiss',
        snoozeDuration: 60,
        inactiveAlarmBehavior: 'power',
      },
    },
  };
}

export function defaultSettings(userId: string): Settings {
  return {
    id: userId,
    timeZone: 'UTC',
    temperatureFormat: 'fahrenheit',
    rebootDaily: true,
    mySide: 'left',
    holdCapBaseline: false,
    left: defaultSideSettings('Left'),
    right: defaultSideSettings('Right'),
    primePodDaily: { enabled: false, time: '14:00' },
  };
}

function defaultDailySchedule(): DailySchedule {
  return {
    temperatures: {},
    power: { on: '21:00', off: '09:00', enabled: false, onTemperature: 82 },
    alarm: {
      time: '09:00',
      vibrationIntensity: 100,
      vibrationPattern: 'rise',
      duration: 10,
      enabled: false,
      alarmTemperature: 82,
    },
  };
}

export function defaultSchedules(): Schedules {
  const side = () => ({
    sunday: defaultDailySchedule(),
    monday: defaultDailySchedule(),
    tuesday: defaultDailySchedule(),
    wednesday: defaultDailySchedule(),
    thursday: defaultDailySchedule(),
    friday: defaultDailySchedule(),
    saturday: defaultDailySchedule(),
  });
  return { left: side(), right: side() };
}

export const DEFAULT_FEATURE_FLAGS: FeatureFlags = { biometrics: false, sentryLogging: false };
