import { DateTime } from 'luxon';
import { describe, expect, test } from 'vitest';
import { defaultSchedules } from '../../src/db/defaults.ts';
import { night, scheduleWeek, settingsIn, ZONE } from '../support/scheduleFixtures.ts';
import { createTestScheduler } from '../support/scheduler.ts';

const local = (seconds: number | null) =>
  seconds === null
    ? null
    : DateTime.fromSeconds(seconds, { zone: ZONE }).toFormat("yyyy-MM-dd'T'HH:mm:ss");

// Several tests tick every 15 s through a whole night (about 2,900 ticks): around 3 s here, twice
// that on a CI runner, so the default 5 s timeout is too tight.
describe('SchedulerRunner', { timeout: 30_000 }, () => {
  test('a night runs each event once, on time, ticking every 15 s', async () => {
    const scheduler = createTestScheduler({ startAt: '2026-11-02T20:00' });
    await scheduler.runBetween('2026-11-02T20:00', '2026-11-03T08:00');
    expect(scheduler.driver.calls).toEqual([
      { method: 'setPower', side: 'left', on: true },
      { method: 'setTargetTemperature', side: 'left', temperatureF: 80 },
      { method: 'setTargetTemperature', side: 'left', temperatureF: 78 },
      { method: 'setTargetTemperature', side: 'left', temperatureF: 74 },
      { method: 'setTargetTemperature', side: 'left', temperatureF: 84 },
      {
        method: 'setAlarm',
        side: 'left',
        alarm: {
          intensity: 80,
          pattern: 'double',
          durationSeconds: 30,
          startAt: expect.any(Number) as number,
        },
      },
      { method: 'setPower', side: 'left', on: false },
    ]);
    expect(scheduler.ledger().map((run) => [run.kind, run.status, local(run.startedAt)])).toEqual([
      ['power-on', 'succeeded', '2026-11-02T21:30:00'],
      ['set-temperature', 'succeeded', '2026-11-02T22:00:00'],
      ['set-temperature', 'succeeded', '2026-11-03T02:30:00'],
      ['set-temperature', 'succeeded', '2026-11-03T06:45:00'],
      ['alarm', 'succeeded', '2026-11-03T07:00:00'],
      ['power-off', 'succeeded', '2026-11-03T07:30:00'],
    ]);
  });

  test('two ticks in the same second do not run an event twice', async () => {
    const scheduler = createTestScheduler({ startAt: '2026-11-02T21:00' });
    await scheduler.tickAt('2026-11-02T21:00');
    await scheduler.tickAt('2026-11-02T21:30');
    await scheduler.tickAt('2026-11-02T21:30');
    expect(scheduler.driver.calls.filter((call) => call.method === 'setPower')).toHaveLength(1);
  });

  test('first start does not run events from before it started', async () => {
    const schedules = scheduleWeek(night({ temperatures: { '22:20': 70 } }));
    const scheduler = createTestScheduler({ startAt: '2026-11-02T22:35', schedules });
    await scheduler.tickAt('2026-11-02T22:35');
    expect(scheduler.driver.calls).toEqual([]);
  });

  test('saving a schedule never back-fires a step whose time already passed', async () => {
    const scheduler = createTestScheduler({ startAt: '2026-11-02T21:00' });
    await scheduler.runBetween('2026-11-02T21:00', '2026-11-02T21:59');
    // At 22:35 the user adds a 22:20 step. That is inside the 20-minute grace, so only the edit
    // rule keeps it from firing late. (The plan's 22:10 example is already outside the grace.)
    scheduler.clock.now = DateTime.fromISO('2026-11-02T22:35', { zone: ZONE }).toSeconds();
    scheduler.saveSchedules(scheduleWeek(night({ temperatures: { '22:20': 70 } })));
    scheduler.runner.markEdited();
    await scheduler.tickAt('2026-11-02T22:36');
    expect(scheduler.driver.calls.filter((call) => call.method === 'setTargetTemperature')).toEqual(
      [{ method: 'setTargetTemperature', side: 'left', temperatureF: 80 }],
    );
  });

  test('after 00:00-03:00 downtime: latest state only, a late alarm is missed, a reboot is not re-run (7.5)', async () => {
    const settings = settingsIn();
    settings.primePodDaily = { enabled: true, time: '03:45' }; // reboot at 02:45
    const schedules = defaultSchedules();
    schedules.left.tuesday = night({
      power: { on: '02:45', off: '09:00', enabled: true, onTemperature: 80 },
      temperatures: { '02:50': 76, '02:55': 72 },
      alarm: { ...night().alarm, time: '02:57' },
    });
    schedules.left.monday = night({
      power: { on: '21:30', off: '23:59', enabled: true, onTemperature: 81 },
      temperatures: { '23:00': 77 },
    });
    const scheduler = createTestScheduler({ startAt: '2026-11-02T21:00', settings, schedules });
    await scheduler.runBetween('2026-11-02T21:00', '2026-11-03T00:00');
    scheduler.driver.calls.length = 0;

    await scheduler.tickAt('2026-11-03T03:00');

    expect(scheduler.driver.calls).toEqual([
      { method: 'setPower', side: 'left', on: true },
      { method: 'setTargetTemperature', side: 'left', temperatureF: 80 },
      { method: 'setTargetTemperature', side: 'left', temperatureF: 72 },
    ]);
    const outcome = (kind: string, time: string) =>
      scheduler.ledger().find((run) => run.kind === kind && run.jobKey.includes(time))?.status;
    expect(outcome('power-off', 'T23:59')).toBe('succeeded');
    expect(outcome('set-temperature', 'T02:50')).toBe('superseded');
    expect(outcome('set-temperature', 'T02:55')).toBe('succeeded');
    expect(outcome('alarm', 'T02:57')).toBe('missed');
    expect(outcome('reboot', 'T02:45')).toBe('missed');
    expect(scheduler.reboots).toEqual([]);
  });

  test('a failing state event is retried each tick inside its grace, then succeeds', async () => {
    const scheduler = createTestScheduler({ startAt: '2026-11-02T21:00' });
    await scheduler.tickAt('2026-11-02T21:00');
    scheduler.driver.failNext(new Error('Franken did not connect'), 3);
    await scheduler.tickAt('2026-11-02T21:30:00');
    expect(scheduler.runner.health().kinds['power-on']).toMatchObject({
      status: 'failed',
      detail: 'Franken did not connect',
    });
    await scheduler.tickAt('2026-11-02T21:30:15');
    await scheduler.tickAt('2026-11-02T21:30:30');
    await scheduler.tickAt('2026-11-02T21:30:45');
    expect(scheduler.ledger()[0]).toMatchObject({ kind: 'power-on', status: 'succeeded' });
    expect(scheduler.runner.health().kinds['power-on']?.status).toBe('succeeded');
    expect(scheduler.driver.calls.filter((call) => call.method === 'setPower')).toHaveLength(4);
  });

  test('a state event still failing when its grace ends is recorded missed with the last error', async () => {
    const scheduler = createTestScheduler({ startAt: '2026-11-02T21:00' });
    await scheduler.tickAt('2026-11-02T21:00');
    scheduler.driver.failNext(new Error('socket gone'), 1000);
    await scheduler.runBetween('2026-11-02T21:30', '2026-11-02T21:51', 60);
    expect(scheduler.ledger()[0]).toMatchObject({
      kind: 'power-on',
      status: 'missed',
      detail: 'last attempt failed: socket gone',
    });
  });

  test('a failed alarm is not retried (at most once)', async () => {
    const scheduler = createTestScheduler({ startAt: '2026-11-02T21:00' });
    await scheduler.runBetween('2026-11-02T21:00', '2026-11-03T06:59');
    scheduler.driver.failNext(new Error('socket gone'));
    await scheduler.tickAt('2026-11-03T07:00:00');
    await scheduler.tickAt('2026-11-03T07:00:15');
    expect(scheduler.ledger().find((run) => run.kind === 'alarm')).toMatchObject({
      status: 'failed',
      detail: 'socket gone',
    });
    expect(scheduler.driver.calls.filter((call) => call.method === 'setAlarm')).toEqual([]);
  });

  test('an alarm on a side that is off is skipped, as before', async () => {
    const schedules = scheduleWeek(
      night({ power: { on: '21:30', off: '06:00', enabled: true, onTemperature: 80 } }),
    );
    const scheduler = createTestScheduler({ startAt: '2026-11-02T21:00', schedules });
    await scheduler.runBetween('2026-11-02T21:00', '2026-11-03T07:01');
    expect(scheduler.ledger().find((run) => run.kind === 'alarm')).toMatchObject({
      status: 'skipped',
      detail: 'side-off',
    });
  });

  test('a reboot is recorded as running before it runs', async () => {
    const settings = settingsIn();
    settings.primePodDaily = { enabled: true, time: '14:00' };
    const scheduler = createTestScheduler({
      startAt: '2026-11-02T12:59',
      settings,
      schedules: defaultSchedules(),
    });
    await scheduler.runBetween('2026-11-02T12:59', '2026-11-02T13:01');
    expect(scheduler.reboots).toEqual([
      { at: expect.any(Number) as number, ledgerStatus: 'running' },
    ]);
  });

  test('nothing runs and nothing is recorded while the clock says 2010', async () => {
    const scheduler = createTestScheduler({ startAt: '2010-01-01T00:00' });
    await scheduler.runBetween('2010-01-01T21:00', '2010-01-02T08:00', 60);
    expect(scheduler.driver.calls).toEqual([]);
    expect(scheduler.ledger()).toEqual([]);
    expect(scheduler.runner.health().clock).toBe('invalid');
  });

  test('sleep analysis and calibration run in the background with the old windows', async () => {
    const settings = settingsIn();
    settings.primePodDaily = { enabled: true, time: '14:00' };
    const scheduler = createTestScheduler({
      startAt: '2026-11-03T07:00',
      settings,
      biometricsEnabled: true,
    });
    await scheduler.runBetween('2026-11-03T07:00', '2026-11-03T14:31');
    await scheduler.runner.drainBackground();
    expect(scheduler.pythonRuns).toEqual([
      {
        script: 'analyze',
        side: 'left',
        // Power-off at 07:30 PST (15:30Z): 12 h before to 1 h after.
        start: '2026-11-03T03:30:00.000Z',
        end: '2026-11-03T16:30:00.000Z',
      },
      {
        script: 'analyze',
        side: 'right',
        // The right side's defaults: no power schedule, power-off time 09:00 PST (17:00Z).
        start: '2026-11-03T05:00:00.000Z',
        end: '2026-11-03T18:00:00.000Z',
      },
      {
        script: 'calibrate',
        side: 'left',
        start: '2026-11-03T16:00:00.000Z',
        end: '2026-11-03T22:00:00.000Z',
      },
      {
        script: 'calibrate',
        side: 'right',
        start: '2026-11-03T16:30:00.000Z',
        end: '2026-11-03T22:30:00.000Z',
      },
    ]);
    expect(scheduler.ledger().find((run) => run.kind === 'analyze-sleep')?.status).toBe(
      'succeeded',
    );
  });
});
