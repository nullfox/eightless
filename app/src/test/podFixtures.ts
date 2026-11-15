// Fake API documents for page tests, typed against the shared schemas so they stay valid.
import type {
  DeviceStatus,
  Health,
  HealthHistory,
  NightOverlay,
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
  holdCapBaseline: false,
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
    { name: 'http', status: 'ok', message: 'responding', since: null, lastOutputAt: null },
    {
      name: 'driver',
      status: 'ok',
      message: 'connected to Franken',
      since: 1_762_300_000,
      lastOutputAt: null,
    },
    {
      name: 'wifi',
      status: 'degraded',
      message: 'no active Wi-Fi network reported',
      since: null,
      lastOutputAt: 1_762_300_030,
    },
  ],
} satisfies Health;

export const healthHistoryFixture = {
  from: 1_762_300_000,
  to: 1_762_386_400,
  strips: [
    {
      component: 'wifi',
      segments: [
        { from: 1_762_300_000, to: 1_762_340_000, status: 'ok', message: 'signal 70%' },
        {
          from: 1_762_340_000,
          to: 1_762_386_400,
          status: 'degraded',
          message: 'no active Wi-Fi network reported',
        },
      ],
    },
    {
      component: 'http',
      segments: [{ from: 1_762_300_000, to: 1_762_386_400, status: 'ok', message: 'responding' }],
    },
  ],
  incidents: [
    {
      component: 'wifi',
      status: 'degraded',
      message: 'no active Wi-Fi network reported',
      from: 1_762_340_000,
      to: null,
    },
  ],
} satisfies HealthHistory;

const NIGHT_START = Date.parse('2026-11-03T17:00:00Z') / 1000; // noon in New York
const overlayNight = (start: number, flags: NightOverlay['flags']): NightOverlay => ({
  side: 'left',
  window: { from: start, to: start + 86_400 },
  scheduledOn: [{ from: start + 10 * 3600, to: start + 19 * 3600 }],
  steps: [
    { at: start + 10 * 3600, temperatureF: 80 },
    { at: start + 12 * 3600, temperatureF: 68 },
  ],
  inBed: [{ from: start + 11.5 * 3600, to: start + 19 * 3600 }],
  flags,
});
/** schedules.overlay: [last night, tonight]. */
export const overlayFixture: NightOverlay[] = [
  overlayNight(NIGHT_START, [
    { kind: 'empty-while-on', from: NIGHT_START + 10 * 3600, to: NIGHT_START + 11.5 * 3600 },
  ]),
  overlayNight(NIGHT_START + 86_400, []),
];
