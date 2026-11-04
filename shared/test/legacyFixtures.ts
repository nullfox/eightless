// Documents in the shape the old server stores and serves. The settings, schedules and services
// values are the old defaults (server/legacy/src/db/{settings,schedules,services}.ts) with a few
// fields changed so every branch of each schema is exercised.

const sideSettings = (name: string) => ({
  name,
  awayMode: false,
  scheduleOverrides: {
    temperatureSchedules: { disabled: false, expiresAt: '' },
    alarm: { disabled: true, timeOverride: '07:30', expiresAt: '2026-11-03T15:00:00.000Z' },
  },
  taps: {
    doubleTap: { type: 'temperature', change: 'decrement', amount: 1 },
    tripleTap: { type: 'temperature', change: 'increment', amount: 2.5 },
    quadTap: {
      type: 'alarm',
      behavior: 'dismiss',
      snoozeDuration: 60,
      inactiveAlarmBehavior: 'power',
    },
  },
});

export const settings = {
  id: '0b3c1f4e-8a52-4d2e-9a43-3f7f8f2a9d10',
  timeZone: 'America/Los_Angeles',
  temperatureFormat: 'fahrenheit',
  rebootDaily: true,
  left: sideSettings('Left'),
  right: { ...sideSettings('Right'), awayMode: true },
  primePodDaily: { enabled: false, time: '14:00' },
};

const dailySchedule = {
  temperatures: { '22:00': 78, '02:30': 74, '06:45': 84 },
  power: { on: '21:00', off: '09:00', enabled: true, onTemperature: 82 },
  alarm: {
    time: '07:00',
    vibrationIntensity: 100,
    vibrationPattern: 'rise',
    duration: 10,
    enabled: true,
    alarmTemperature: 86,
  },
};

const emptyDailySchedule = {
  temperatures: {},
  power: { on: '21:00', off: '09:00', enabled: false, onTemperature: 82 },
  alarm: {
    time: '09:00',
    vibrationIntensity: 1,
    vibrationPattern: 'double',
    duration: 180,
    enabled: false,
    alarmTemperature: 55,
  },
};

const sideSchedule = {
  sunday: dailySchedule,
  monday: emptyDailySchedule,
  tuesday: dailySchedule,
  wednesday: emptyDailySchedule,
  thursday: dailySchedule,
  friday: emptyDailySchedule,
  saturday: dailySchedule,
};

export const schedules = { left: sideSchedule, right: sideSchedule };

const statusInfo = (name: string) => ({
  name,
  message: '',
  status: 'not_started',
  description: 'Analyzes sleep period',
  timestamp: '',
});

export const services = {
  sentryLogging: { enabled: false },
  biometrics: {
    enabled: true,
    jobs: {
      installation: { ...statusInfo('Biometrics installation'), status: 'healthy' },
      stream: {
        name: 'Biometrics stream',
        message: 'ok',
        status: 'started',
        description: 'Stream',
      },
      analyzeSleepLeft: statusInfo('Analyze sleep - left'),
      analyzeSleepRight: { ...statusInfo('Analyze sleep - right'), status: 'failed' },
      calibrateLeft: statusInfo('Calibration job - Left'),
      calibrateRight: { ...statusInfo('Calibration job - Right'), status: 'retrying' },
    },
  },
};

const sideStatus = {
  currentTemperatureLevel: -12,
  currentTemperatureF: 79,
  targetTemperatureF: 77,
  secondsRemaining: 30123,
  isOn: true,
  isAlarmVibrating: false,
  taps: { doubleTap: 3, tripleTap: 0, quadTap: 1 },
};

export const deviceStatus = {
  left: sideStatus,
  right: { ...sideStatus, isOn: false, targetTemperatureF: 110, taps: undefined },
  waterLevel: 'true',
  isPriming: false,
  settings: { v: 1, gainLeft: 400, gainRight: 400, ledBrightness: 50 },
  coverVersion: 'Pod 4',
  hubVersion: 'Pod 4',
  freeSleep: { version: '3.0.3', branch: 'main' },
  wifiStrength: -48,
};

export const sleepRecord = {
  id: 7,
  side: 'left',
  entered_bed_at: '2026-11-02T06:10:00Z',
  left_bed_at: '2026-11-02T14:05:00Z',
  sleep_period_seconds: 28500,
  times_exited_bed: 1,
  present_intervals: [
    ['2026-11-02T06:10:00Z', '2026-11-02T09:00:00Z'],
    ['2026-11-02T09:05:00Z', '2026-11-02T14:05:00Z'],
  ],
  not_present_intervals: [['2026-11-02T09:00:00Z', '2026-11-02T09:05:00Z']],
};

export const vitalsRecord = {
  side: 'right',
  timestamp: 1762070400,
  heart_rate: 58,
  hrv: 45,
  breathing_rate: 14,
};

export const movementRecord = { id: 3, side: 'left', timestamp: 1762070400, total_movement: 412 };
