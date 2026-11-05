import { describe, expect, test } from 'vitest';
import { LegacyImportError } from '../../src/db/legacy/importLegacyJson.ts';
import { buildHealth, toLegacyServerStatus, type HealthInputs } from '../../src/system/health.ts';

const healthy: HealthInputs = {
  database: { status: 'existing' },
  driver: { kind: 'connected', since: 10 },
  monitor: { kind: 'healthy', since: 11 },
  scheduler: {
    clock: 'valid',
    tickError: undefined,
    kinds: { 'power-on': { status: 'succeeded', at: 5, detail: null } },
  },
  biometricsEnabled: true,
  pythonVenvPresent: true,
  streamer: { name: 'stream', status: 'healthy', message: '', updatedAt: 9 },
  wifiStrength: 70,
  autopilot: {},
};

const statusOf = (inputs: HealthInputs, name: string) =>
  buildHealth(inputs).components.find((entry) => entry.name === name)?.status;

describe('buildHealth', () => {
  test('all good is ok', () => {
    expect(buildHealth(healthy).status).toBe('ok');
  });

  test.each<[string, Partial<HealthInputs>, string, 'degraded' | 'failed']>([
    [
      'legacy import failure',
      {
        database: {
          status: 'legacy-import-failed',
          error: new LegacyImportError('settingsDB.json', 'timeZone', 'bad'),
        },
      },
      'legacyImport',
      'failed',
    ],
    [
      'driver failed',
      { driver: { kind: 'failed', since: 1, reason: 'Franken did not connect after 10 attempts' } },
      'driver',
      'failed',
    ],
    ['driver connecting', { driver: { kind: 'connecting', since: 1 } }, 'driver', 'degraded'],
    [
      'monitor failed',
      { monitor: { kind: 'failed', since: 1, reason: 'socket gone' } },
      'driverMonitor',
      'failed',
    ],
    ['scheduler not running', { scheduler: undefined }, 'scheduler', 'failed'],
    [
      'scheduler tick error',
      { scheduler: { clock: 'valid', tickError: 'bad expiresAt', kinds: {} } },
      'scheduler',
      'failed',
    ],
    [
      'clock not set',
      { scheduler: { clock: 'invalid', tickError: undefined, kinds: {} } },
      'clock',
      'degraded',
    ],
    [
      'a missed alarm',
      {
        scheduler: {
          clock: 'valid',
          tickError: undefined,
          kinds: { alarm: { status: 'missed', at: 1, detail: null } },
        },
      },
      'scheduler.alarm',
      'degraded',
    ],
    ['venv missing with biometrics on', { pythonVenvPresent: false }, 'pythonVenv', 'failed'],
    [
      'streamer failed',
      { streamer: { name: 'stream', status: 'failed', message: 'boom', updatedAt: 1 } },
      'streamer',
      'failed',
    ],
    ['streamer never reported', { streamer: undefined }, 'streamer', 'degraded'],
    ['no wifi', { wifiStrength: 0 }, 'wifi', 'degraded'],
    [
      'an Autopilot change not sent',
      { autopilot: { left: { at: 1, error: 'Franken did not connect' } } },
      'autopilot',
      'degraded',
    ],
  ])('%s shows up and rolls up', (_name, change, componentName, expected) => {
    const inputs = { ...healthy, ...change };
    expect(statusOf(inputs, componentName)).toBe(expected);
    expect(buildHealth(inputs).status).toBe(expected);
  });

  test('biometrics off: a missing venv and a silent streamer are fine', () => {
    expect(
      buildHealth({
        ...healthy,
        biometricsEnabled: false,
        pythonVenvPresent: false,
        streamer: undefined,
      }).status,
    ).toBe('ok');
  });

  test('the old serverStatus shape is filled for debug.sh', () => {
    const legacy = toLegacyServerStatus(
      buildHealth({ ...healthy, driver: { kind: 'failed', since: 1, reason: 'gone' } }),
    );
    expect(legacy.franken).toEqual({
      name: 'Franken sock',
      status: 'failed',
      description: '',
      message: 'gone',
    });
    expect(legacy.powerSchedule?.status).toBe('healthy');
    expect(legacy.alarmSchedule?.status).toBe('not_started');
  });
});
