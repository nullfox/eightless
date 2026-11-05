// Process entry point: wiring only.
import path from 'node:path';
import { serve } from '@hono/node-server';
import { loadConfig } from './config.ts';
import { openDatabase } from './db/connection.ts';
import { initializeDatabase } from './db/initialize.ts';
import { getFeatureFlags } from './db/repositories/featureFlags.ts';
import { getSchedules } from './db/repositories/schedules.ts';
import { getSettings } from './db/repositories/settings.ts';
import { createAlarmExecutor } from './device/alarm.ts';
import { createDeviceService } from './device/deviceService.ts';
import { handleGesture } from './device/gestures.ts';
import {
  coverModelFromSensorLabel,
  resolveDacSocketPath,
  statusPollIntervalMs,
} from './driver/adapters/podModel.ts';
import { FakeDriver } from './driver/fake/fakeDriver.ts';
import { FrankenConnection } from './driver/franken/connection.ts';
import { createFrankenDriver } from './driver/franken/frankenDriver.ts';
import { DriverMonitor } from './driver/monitor.ts';
import type { PodDriver } from './driver/podDriver.ts';
import { createHttpApp } from './http/app.ts';
import { createPythonJobs, execPython } from './python/pythonJobs.ts';
import { createEventActions } from './scheduling/actions.ts';
import { SchedulerRunner } from './scheduling/runner.ts';
import { rebootPod, runCommand } from './system/commands.ts';
import { createAppRouter } from './trpc/appRouter.ts';
import { loadServerInfo } from './system/version.ts';

// The bundle runs from server/dist/, the sources from server/src/; both sit one level below server/.
const serverDir = path.resolve(import.meta.dirname, '..');
const config = loadConfig(process.env, serverDir);
const now = () => Math.floor(Date.now() / 1000);

const database = openDatabase({
  file: config.databaseFile,
  migrationsFolder: config.migrationsFolder,
});
const initialization = initializeDatabase({
  db: database.db,
  dataFolder: config.dataFolder,
  now: new Date(),
  newUserId: crypto.randomUUID(),
});
// Rule 4.4: a failed legacy import keeps the web server up; health reports it (P5-8).
if (initialization.status === 'legacy-import-failed') {
  console.error(`Legacy settings import failed, nothing imported: ${initialization.error.message}`);
} else {
  console.log(`Database ready (${initialization.status})`);
}

// The only place that chooses between hardware and the fake (P3-6).
const driver: PodDriver =
  config.env === 'local'
    ? new FakeDriver(now)
    : createFrankenDriver(
        new FrankenConnection({
          socketPath: resolveDacSocketPath(config.dataFolder),
          responseTimeoutMs: 10_000,
          connectTimeoutMs: 25_000,
          maxConnectAttempts: 10,
          recordFile: config.frankenRecordFile,
          now,
        }),
      );

const monitor = new DriverMonitor({
  driver,
  intervalMs: (status) =>
    statusPollIntervalMs(status && coverModelFromSensorLabel(status.sensorLabel)),
  now,
});
// Rule 4.4: with a failed legacy import nothing may act on the (empty) settings and schedules.
let scheduler: SchedulerRunner | undefined;
if (initialization.status !== 'legacy-import-failed') {
  const db = database.db;
  const getCurrentSettings = () => getSettings(db);
  const deviceService = createDeviceService({ driver, getSettings: getCurrentSettings });
  monitor.subscribe((event) => {
    const status = monitor.latest();
    if (event.kind !== 'gesture' || !status) return;
    // No caller to return the failure to; health picks it up in P5-8.
    handleGesture(event, { settings: getCurrentSettings(), status, deviceService }).catch(
      (error: unknown) => {
        console.error(`Gesture ${event.gesture} on ${event.side} failed:`, error);
      },
    );
  });

  scheduler = new SchedulerRunner({
    db,
    now,
    actions: createEventActions({
      deviceService,
      alarms: createAlarmExecutor({ driver, getSettings: getCurrentSettings, now }),
      driver,
      // A laptop never runs `sudo reboot`.
      reboot:
        config.env === 'local'
          ? () => {
              console.log('Scheduled reboot skipped (ENV=local)');
              return Promise.resolve();
            }
          : () => rebootPod(runCommand),
      python: createPythonJobs({
        pythonPath: '/home/dac/venv/bin/python',
        biometricsDir: path.join(serverDir, '..', 'biometrics'),
        executor: execPython,
        timeoutMs: 10 * 60 * 1000,
      }),
    }),
    loadContext: () => ({
      settings: getSettings(db),
      schedules: getSchedules(db),
      biometricsEnabled: getFeatureFlags(db).biometrics,
    }),
  });
  scheduler.start(15_000);
}
monitor.start();

const appRouter = createAppRouter({ serverInfo: loadServerInfo() });
const app = createHttpApp({ appRouter, publicDir: config.publicDir });

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`eightless server listening on port ${String(info.port)} (${config.env})`);
});

function shutdown(signal: string) {
  console.log(`Received ${signal}, shutting down`);
  monitor.stop();
  scheduler?.stop();
  server.close((error) => {
    if (error) throw error;
    driver.close().then(
      () => {
        database.close();
        process.exit(0);
      },
      (closeError: unknown) => {
        console.error('Driver close failed:', closeError);
        process.exit(1);
      },
    );
  });
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
