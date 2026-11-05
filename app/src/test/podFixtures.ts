// Fake API documents for page tests, typed against the shared schemas so they stay valid.
import type {
  DeviceStatus,
  Health,
  Services,
  Settings,
  SideSettings,
  StatusInfo,
} from '@free-sleep/shared';

function sideSettings(name: string): SideSettings {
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

export const settingsFixture = {
  id: 'test-user',
  timeZone: 'America/New_York',
  temperatureFormat: 'fahrenheit',
  rebootDaily: true,
  mySide: 'left',
  left: sideSettings('Left'),
  right: sideSettings('Right'),
  primePodDaily: { enabled: false, time: '14:00' },
} satisfies Settings;

const sideStatus = {
  currentTemperatureLevel: 0,
  currentTemperatureF: 82,
  targetTemperatureF: 82,
  secondsRemaining: 0,
  isOn: false,
  isAlarmVibrating: false,
};

export const deviceStatusFixture = {
  left: sideStatus,
  right: sideStatus,
  waterLevel: 'true',
  isPriming: false,
  settings: { v: 1, gainLeft: 400, gainRight: 400, ledBrightness: 40 },
  coverVersion: 'Pod 4',
  hubVersion: 'Pod 4',
  freeSleep: { version: '3.0.3', branch: 'main' },
  wifiStrength: 55,
} satisfies DeviceStatus;

const job = (name: string, status: StatusInfo['status'], message = ''): StatusInfo => ({
  name,
  status,
  description: `${name} description`,
  message,
  timestamp: '2026-11-04T12:00:00.000Z',
});

export const servicesFixture = {
  sentryLogging: { enabled: false },
  biometrics: {
    enabled: false,
    jobs: {
      installation: job('Biometrics installation', 'healthy'),
      stream: job('Biometrics stream', 'not_started'),
      analyzeSleepLeft: job('Analyze sleep - left', 'healthy'),
      analyzeSleepRight: job('Analyze sleep - right', 'failed', 'no data'),
      calibrateLeft: job('Calibration job - Left', 'healthy'),
      calibrateRight: job('Calibration job - Right', 'healthy'),
    },
  },
} satisfies Services;

export const healthFixture = {
  status: 'degraded',
  components: [
    { name: 'http', status: 'ok', message: 'responding', since: null },
    { name: 'driver', status: 'ok', message: 'connected to Franken', since: 1_762_300_000 },
    { name: 'wifi', status: 'degraded', message: 'no active Wi-Fi network reported', since: null },
  ],
} satisfies Health;
