// A scheduler on an in-memory database, the FakeDriver and a fake clock, with real actions.
import type { Schedules, Settings, Side } from '@free-sleep/shared';
import { getFeatureFlags, saveFeatureFlags } from '../../src/db/repositories/featureFlags.ts';
import { listJobRuns } from '../../src/db/repositories/jobRuns.ts';
import { getSchedules, saveSchedules } from '../../src/db/repositories/schedules.ts';
import { getSettings, saveSettings } from '../../src/db/repositories/settings.ts';
import { createAlarmExecutor } from '../../src/device/alarm.ts';
import { createDeviceService } from '../../src/device/deviceService.ts';
import { FakeDriver } from '../../src/driver/fake/fakeDriver.ts';
import type { PythonJobs } from '../../src/python/pythonJobs.ts';
import { createEventActions } from '../../src/scheduling/actions.ts';
import { SchedulerRunner } from '../../src/scheduling/runner.ts';
import { openTestDatabase } from './database.ts';
import { localSeconds, scheduleWeek, settingsIn } from './scheduleFixtures.ts';

export function createTestScheduler(options: {
  startAt: string;
  settings?: Settings;
  schedules?: Schedules;
  biometricsEnabled?: boolean;
  zone?: string;
}) {
  const zone = options.zone ?? 'America/Los_Angeles';
  const clock = { now: localSeconds(options.startAt, zone) };
  const { db } = openTestDatabase();
  saveSettings(db, options.settings ?? settingsIn());
  saveSchedules(db, options.schedules ?? scheduleWeek());
  saveFeatureFlags(db, { biometrics: options.biometricsEnabled ?? false, sentryLogging: false });

  const driver = new FakeDriver(() => clock.now);
  const currentSettings = () => getSettings(db);
  const reboots: { at: number; ledgerStatus: string | undefined }[] = [];
  const pythonRuns: { script: 'analyze' | 'calibrate'; side: Side; start: string; end: string }[] =
    [];
  const python: PythonJobs = {
    analyzeSleep: (side, start, end) => {
      pythonRuns.push({
        script: 'analyze',
        side,
        start: start.toISOString(),
        end: end.toISOString(),
      });
      return Promise.resolve({ kind: 'succeeded' });
    },
    calibrate: (side, start, end) => {
      pythonRuns.push({
        script: 'calibrate',
        side,
        start: start.toISOString(),
        end: end.toISOString(),
      });
      return Promise.resolve({ kind: 'succeeded' });
    },
  };
  const actions = createEventActions({
    deviceService: createDeviceService({ driver, getSettings: currentSettings }),
    alarms: createAlarmExecutor({ driver, getSettings: currentSettings, now: () => clock.now }),
    driver,
    reboot: () => {
      const row = listJobRuns(db, { from: 0, to: clock.now }).find((run) => run.kind === 'reboot');
      reboots.push({ at: clock.now, ledgerStatus: row?.status });
      return Promise.resolve();
    },
    python,
  });
  const runner = new SchedulerRunner({
    db,
    now: () => clock.now,
    actions,
    loadContext: () => ({
      settings: getSettings(db),
      schedules: getSchedules(db),
      biometricsEnabled: getFeatureFlags(db).biometrics,
    }),
  });

  const tickAt = async (wall: string) => {
    clock.now = localSeconds(wall, zone);
    await runner.tick();
  };
  /** Ticks every `stepSeconds` from `fromWall` up to and including `toWall`. */
  const runBetween = async (fromWall: string, toWall: string, stepSeconds = 15) => {
    const end = localSeconds(toWall, zone);
    for (clock.now = localSeconds(fromWall, zone); clock.now <= end; clock.now += stepSeconds)
      await runner.tick();
  };
  const ledger = () => listJobRuns(db, { from: 0, to: Number.MAX_SAFE_INTEGER });

  return {
    db,
    clock,
    driver,
    runner,
    tickAt,
    runBetween,
    ledger,
    reboots,
    pythonRuns,
    saveSchedules: (value: Schedules) => {
      saveSchedules(db, value);
    },
  };
}
