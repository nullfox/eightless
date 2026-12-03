// Process entry point: wiring only.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { serve } from '@hono/node-server';
import { GITHUB_REPO } from '@free-sleep/shared';
import { AutopilotRunner } from './autopilot/runner.ts';
import { loadConfig } from './config.ts';
import { openDatabase } from './db/connection.ts';
import { initializeDatabase } from './db/initialize.ts';
import { getFeatureFlags } from './db/repositories/featureFlags.ts';
import { getSchedules } from './db/repositories/schedules.ts';
import { latestVitalsAt } from './db/repositories/metrics.ts';
import { getServiceHealth, setServiceHealth } from './db/repositories/serviceHealth.ts';
import { getSettings } from './db/repositories/settings.ts';
import { createAlarmExecutor } from './device/alarm.ts';
import { createDeviceService } from './device/deviceService.ts';
import { handleGesture } from './device/gestures.ts';
import {
  coverModelFromSensorLabel,
  detectHubModel,
  resolveDacSocketPath,
  statusPollIntervalMs,
  type PodModel,
} from './driver/adapters/podModel.ts';
import { FakeDriver } from './driver/fake/fakeDriver.ts';
import { FrankenConnection } from './driver/franken/connection.ts';
import { createFrankenDriver } from './driver/franken/frankenDriver.ts';
import { DriverMonitor } from './driver/monitor.ts';
import type { PodDriver } from './driver/podDriver.ts';
import { createHttpApp } from './http/app.ts';
import { createPresenceTracker } from './metrics/presence.ts';
import { withHealthReporting } from './python/healthReporting.ts';
import { createPythonJobs, execPython } from './python/pythonJobs.ts';
import { createEventActions } from './scheduling/actions.ts';
import { SchedulerRunner } from './scheduling/runner.ts';
import { rebootPod, runCommand, startBiometricsInstall, updatePod } from './system/commands.ts';
import { buildHealth } from './system/health.ts';
import { createHealthRecorder } from './system/healthHistory.ts';
import { createSampler, readDisk, readMachine } from './system/samples.ts';
import { startSentry, stopSentry } from './system/sentry.ts';
import { checkForUpdate, loadServerInfo } from './system/version.ts';
import { readWifiSignal } from './system/wifi.ts';
import { createAppRouter } from './trpc/appRouter.ts';
import type { ApiDeps } from './trpc/deps.ts';

// The bundle runs from server/dist/, the sources from server/src/; both sit one level below server/.
const serverDir = path.resolve(import.meta.dirname, '..');
const config = loadConfig(process.env, serverDir);
const isLocal = config.env === 'local';
const now = () => Math.floor(Date.now() / 1000);
const serverInfo = loadServerInfo();
const PYTHON_PATH = '/home/dac/venv/bin/python';
// Exactly the path sudoers allows.
const BIOMETRICS_INSTALLER = '/home/dac/free-sleep/scripts/enable_biometrics.sh';

const database = openDatabase({
  file: config.databaseFile,
  migrationsFolder: config.migrationsFolder,
});
const db = database.db;
const initialization = initializeDatabase({
  db,
  dataFolder: config.dataFolder,
  now: new Date(),
  newUserId: crypto.randomUUID(),
});
const initialized = initialization.status !== 'legacy-import-failed';
// Rule 4.4: a failed legacy import keeps the web server up; health and the UI report it.
if (!initialized)
  console.error(`Legacy settings import failed, nothing imported: ${initialization.error.message}`);
else console.log(`Database ready (${initialization.status})`);

// The only place that chooses between hardware and the fake.
const driver: PodDriver = isLocal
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

const sampler = createSampler({
  db,
  now,
  readMachine: () => readMachine(config.dataFolder),
  counters: () => ({
    frankenReconnects: driver.reconnectCount(),
    statusReadFailures: monitor.failedPollCount(),
  }),
});

let hubModel: PodModel = 'Version not found';
detectHubModel().then(
  (model) => (hubModel = model),
  (error: unknown) => {
    console.error('Hub model detection failed:', error);
  },
);
// Polled like the old server (every 10 s); 0 means unknown.
let wifiStrength = 0;
const refreshWifi = () => void readWifiSignal().then((signal) => (wifiStrength = signal));
refreshWifi();
const wifiTimer = setInterval(refreshWifi, 10_000);

const getCurrentSettings = () => getSettings(db);
const biometricsEnabled = () => initialized && getFeatureFlags(db).biometrics;
const deviceService = createDeviceService({ driver, getSettings: getCurrentSettings });
const alarms = createAlarmExecutor({ driver, getSettings: getCurrentSettings, now });
const python = withHealthReporting(
  createPythonJobs({
    pythonPath: PYTHON_PATH,
    biometricsDir: path.join(serverDir, '..', 'biometrics'),
    executor: execPython,
    timeoutMs: 10 * 60 * 1000,
  }),
  { db, now },
);
// A laptop never reboots, updates or installs anything.
const skipped = (what: string) => () => {
  console.log(`${what} skipped (ENV=local)`);
  return Promise.resolve();
};
const commands = {
  reboot: isLocal ? skipped('Reboot') : () => rebootPod(runCommand),
  update: isLocal ? skipped('Update') : () => updatePod(runCommand),
  // On a Pod the install script reports its own progress. A laptop has nothing to install, so it
  // reports success itself after a moment, letting the app's install flow be tried end to end.
  startBiometricsInstall: isLocal
    ? () => {
        void skipped('Biometrics install')();
        setTimeout(() => {
          setServiceHealth(db, {
            name: 'installation',
            status: 'healthy',
            message: 'Simulated install (no Pod, ENV=local)',
            updatedAt: now(),
          });
        }, 3_000);
      }
    : () => {
        startBiometricsInstall(BIOMETRICS_INSTALLER);
      },
};
const sentry = {
  start: () =>
    void startSentry({
      dsn: config.sentryDsn,
      enabled: true,
      release: serverInfo.version,
      environment: config.env,
    }),
  stop: stopSentry,
};
if (initialized && getFeatureFlags(db).sentryLogging) sentry.start();

let scheduler: SchedulerRunner | undefined;
let autopilot: AutopilotRunner | undefined;
if (initialized) {
  monitor.subscribe((event) => {
    const status = monitor.latest();
    if (event.kind !== 'gesture' || !status) return;
    // No caller to return the failure to; it is logged and the next tap retries.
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
      alarms,
      driver,
      reboot: () => {
        // The last reading before the reboot; a failed sample must not stop the reboot.
        try {
          sampler.record('before-reboot');
        } catch (error) {
          console.error('System sample before reboot failed:', error);
        }
        return commands.reboot();
      },
      python,
    }),
    loadContext: () => ({
      settings: getSettings(db),
      schedules: getSchedules(db),
      biometricsEnabled: biometricsEnabled(),
    }),
  });
  scheduler.start(15_000);
  autopilot = new AutopilotRunner({
    db,
    driver,
    deviceService,
    alarms,
    now,
    loadContext: () => ({ settings: getSettings(db), schedules: getSchedules(db) }),
  });
  autopilot.start(5 * 60 * 1000);
}
monitor.start();
sampler.start();

const presence = createPresenceTracker({ db, now });
const deps: ApiDeps = {
  db,
  driver,
  monitor,
  deviceService,
  alarms,
  scheduler,
  presence,
  python,
  commands,
  sentry,
  now,
  serverInfo,
  hubModel: () => hubModel,
  wifiStrength: () => wifiStrength,
  health: () =>
    buildHealth({
      now: now(),
      database: initialization,
      driver: driver.connectionState(),
      monitor: monitor.state(),
      scheduler: scheduler?.health(),
      biometricsEnabled: biometricsEnabled(),
      pythonVenvPresent: existsSync(PYTHON_PATH),
      streamer: initialized ? getServiceHealth(db, 'stream') : undefined,
      vitals: {
        latestAt: latestVitalsAt(db),
        someoneInBed: presence.get().left.present || presence.get().right.present,
      },
      wifiStrength,
      disk: readDisk(config.dataFolder),
      autopilot: autopilot?.health(),
    }),
  logFolders: [path.join(config.dataFolder, 'logs'), '/var/log'],
  checkForUpdate: () =>
    checkForUpdate({
      url: `https://raw.githubusercontent.com/${GITHUB_REPO}/main/server/src/serverInfo.json`,
      current: serverInfo,
      fetch,
      timeoutMs: 5_000,
    }),
};

const healthRecorder = createHealthRecorder({ db, now, health: deps.health });
healthRecorder.start();

const app = createHttpApp({
  appRouter: createAppRouter(deps),
  deps,
  publicDir: config.publicDir,
  allowedOrigin: config.allowedOrigin,
});
const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`eightless server listening on port ${String(info.port)} (${config.env})`);
});

function shutdown(signal: string) {
  console.log(`Received ${signal}, shutting down`);
  monitor.stop();
  sampler.stop();
  healthRecorder.stop();
  scheduler?.stop();
  autopilot?.stop();
  clearInterval(wifiTimer);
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
