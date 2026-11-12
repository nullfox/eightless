// A real ApiDeps on an in-memory database and the FakeDriver, with recording fakes for side effects.
import type { Health } from '@free-sleep/shared';
import { initializeDatabase } from '../../src/db/initialize.ts';
import { getSettings } from '../../src/db/repositories/settings.ts';
import { createAlarmExecutor } from '../../src/device/alarm.ts';
import { createDeviceService } from '../../src/device/deviceService.ts';
import { FakeDriver } from '../../src/driver/fake/fakeDriver.ts';
import { DriverMonitor } from '../../src/driver/monitor.ts';
import { createHttpApp } from '../../src/http/app.ts';
import { createPresenceTracker } from '../../src/metrics/presence.ts';
import type { PythonJobs } from '../../src/python/pythonJobs.ts';
import { createAppRouter } from '../../src/trpc/appRouter.ts';
import type { ApiDeps } from '../../src/trpc/deps.ts';
import { openTestDatabase } from './database.ts';

export function createTestApi(options: { now?: number; health?: Health } = {}) {
  const clock = { now: options.now ?? 1_793_800_000 }; // 2026-11-04T15:46:40Z
  const { db } = openTestDatabase();
  initializeDatabase({
    db,
    dataFolder: '/nonexistent',
    now: new Date(clock.now * 1000),
    newUserId: 'user-1',
  });
  const driver = new FakeDriver(() => clock.now);
  const monitor = new DriverMonitor({ driver, intervalMs: () => 2_000, now: () => clock.now });
  const getCurrentSettings = () => getSettings(db);
  const recorded = {
    edits: 0,
    commands: [] as string[],
    sentry: [] as string[],
    python: [] as { job: string; side: string; start: string; end: string }[],
  };
  const python: PythonJobs = {
    analyzeSleep: (side, start, end) => {
      recorded.python.push({
        job: 'analyzeSleep',
        side,
        start: start.toISOString(),
        end: end.toISOString(),
      });
      return Promise.resolve({ kind: 'succeeded' });
    },
    calibrate: (side, start, end) => {
      recorded.python.push({
        job: 'calibrate',
        side,
        start: start.toISOString(),
        end: end.toISOString(),
      });
      return Promise.resolve({ kind: 'succeeded' });
    },
  };
  const deps: ApiDeps = {
    db,
    driver,
    monitor,
    deviceService: createDeviceService({ driver, getSettings: getCurrentSettings }),
    alarms: createAlarmExecutor({ driver, getSettings: getCurrentSettings, now: () => clock.now }),
    scheduler: {
      markEdited: () => {
        recorded.edits++;
      },
    },
    presence: createPresenceTracker({ db, now: () => clock.now }),
    python,
    commands: {
      reboot: () => {
        recorded.commands.push('reboot');
        return Promise.resolve();
      },
      update: () => {
        recorded.commands.push('update');
        return Promise.resolve();
      },
      startBiometricsInstall: () => {
        recorded.commands.push('enable-biometrics');
      },
    },
    sentry: {
      start: () => {
        recorded.sentry.push('start');
      },
      stop: () => {
        recorded.sentry.push('stop');
        return Promise.resolve();
      },
    },
    now: () => clock.now,
    serverInfo: { version: '3.0.3', branch: 'main' },
    hubModel: () => 'Pod 4',
    wifiStrength: () => 64,
    health: () =>
      options.health ?? {
        status: 'ok',
        components: [
          { name: 'http', status: 'ok', message: 'responding', since: null, lastOutputAt: null },
        ],
      },
    logFolders: ['/nonexistent'],
    checkForUpdate: () => Promise.resolve({ latest: undefined, reason: 'offline' }),
  };
  const appRouter = createAppRouter(deps);
  const caller = (authorized = true) => appRouter.createCaller({ authorized });
  const http = (remote = '192.168.1.20') =>
    createHttpApp({
      appRouter,
      deps,
      publicDir: '/nonexistent',
      allowedOrigin: undefined,
      remoteAddress: () => remote,
    });
  return { db, clock, driver, monitor, deps, recorded, caller, http };
}
