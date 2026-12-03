import { describe, expect, test } from 'vitest';
import { LegacyImportError } from '../../src/db/legacy/importLegacyJson.ts';
import { buildHealth, toLegacyServerStatus, type HealthInputs } from '../../src/system/health.ts';

const healthy: HealthInputs = {
  now: 100,
  database: { status: 'existing' },
  driver: { kind: 'connected', since: 10 },
  monitor: { kind: 'healthy', since: 11, lastPollAt: 99 },
  scheduler: {
    clock: 'valid',
    tickError: undefined,
    kinds: { 'power-on': { status: 'succeeded', at: 5, detail: null } },
  },
  biometricsEnabled: true,
  pythonVenvPresent: true,
  streamer: { name: 'stream', status: 'healthy', message: '', updatedAt: 9 },
  vitals: { latestAt: 90, someoneInBed: true },
  wifiStrength: 70,
  disk: { freeBytes: 14_000_000_000, totalBytes: 15_000_000_000 },
  autopilot: {},
};

const statusOf = (inputs: HealthInputs, name: string) =>
  buildHealth(inputs).components.find((entry) => entry.name === name)?.status;

describe('buildHealth', () => {
  test('all good is ok', () => {
    expect(buildHealth(healthy).status).toBe('ok');
  });

  test('disk under 10% free is degraded, never failed', () => {
    const disk = (freeBytes: number) =>
      buildHealth({ ...healthy, disk: { freeBytes, totalBytes: 1_000_000_000 } });
    expect(disk(100_000_000).components.find((entry) => entry.name === 'disk')).toMatchObject({
      status: 'ok',
      message: '100 MB free (10%)',
    });
    expect(disk(99_000_000).components.find((entry) => entry.name === 'disk')?.status).toBe(
      'degraded',
    );
    expect(disk(0).status).toBe('degraded');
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
    [
      'a monitor that stopped polling without failing',
      { monitor: { kind: 'healthy', since: 11, lastPollAt: 20 } },
      'driverMonitor',
      'degraded',
    ],
    [
      'someone in bed and no reading for 21 minutes',
      { now: 90 + 21 * 60, vitals: { latestAt: 90, someoneInBed: true } },
      'vitals',
      'degraded',
    ],
    [
      'someone in bed and no reading ever',
      { vitals: { latestAt: null, someoneInBed: true } },
      'vitals',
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

  test('an empty bed with old readings is idle, not stalled', () => {
    const inputs = {
      ...healthy,
      now: 90 + 9 * 3600,
      vitals: { latestAt: 90, someoneInBed: false },
    };
    expect(statusOf(inputs, 'vitals')).toBe('ok');
    expect(buildHealth(inputs).components.find((entry) => entry.name === 'vitals')).toMatchObject({
      message: 'idle (nobody in bed)',
      lastOutputAt: 90,
    });
  });

  test('components that produce output report when they last did', () => {
    const byName = Object.fromEntries(
      buildHealth(healthy).components.map((entry) => [entry.name, entry.lastOutputAt]),
    );
    expect(byName).toMatchObject({ driverMonitor: 99, streamer: 9, vitals: 90, http: null });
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
