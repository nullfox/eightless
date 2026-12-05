// P4 gate: replay a varied week through the runner for 8 simulated days across the 2026 fall-back
// night, and compare the hardware calls with what the old schedulers would have issued.
import type { Schedules } from '@free-sleep/shared';
import { DateTime } from 'luxon';
import { beforeAll, describe, expect, test } from 'vitest';
import { defaultSchedules } from '../../src/db/defaults.ts';
import { planEvents } from '../../src/scheduling/planner.ts';
import { localSeconds, night, settingsIn, ZONE } from '../support/scheduleFixtures.ts';
import { createTestScheduler } from '../support/scheduler.ts';

function week(): Schedules {
  const schedules = defaultSchedules();
  for (const day of ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday'] as const)
    schedules.left[day] = night();
  // Friday: power schedule off, one step (steps still run, as before).
  schedules.left.friday = night({
    power: { ...night().power, enabled: false },
    temperatures: { '23:00': 75 },
  });
  // Saturday: a 14-hour overnight ending after noon, with a step inside the fall-back hour.
  schedules.left.saturday = night({
    power: { on: '23:15', off: '13:15', enabled: true, onTemperature: 79 },
    temperatures: { '01:30': 76 },
    alarm: { ...night().alarm, time: '09:00' },
  });
  for (const day of ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'] as const) {
    schedules.right[day] = night({
      power: { on: '22:00', off: '06:00', enabled: true, onTemperature: 78 },
      temperatures: { '00:00': 70 },
      alarm: { ...night().alarm, enabled: false },
    });
  }
  return schedules;
}

const settings = settingsIn();
settings.primePodDaily = { enabled: true, time: '14:00' };
const START = '2026-10-28T00:00';
const END = '2026-11-05T00:00';

type Trace = string[];
const trace: Trace = [];
let scheduler: ReturnType<typeof createTestScheduler>;

const local = (seconds: number) =>
  DateTime.fromSeconds(seconds, { zone: ZONE }).toFormat("yyyy-MM-dd'T'HH:mmZZ");

beforeAll(async () => {
  scheduler = createTestScheduler({
    startAt: START,
    settings,
    schedules: week(),
    biometricsEnabled: true,
  });
  const { driver, runner, clock } = scheduler;
  // Interleave every hardware call, Python run and reboot into one trace, stamped with the clock.
  let seenCalls = 0;
  let seenPython = 0;
  let seenReboots = 0;
  const end = localSeconds(END);
  for (clock.now = localSeconds(START); clock.now <= end; clock.now += 60) {
    await runner.tick();
    await runner.drainBackground();
    for (const call of driver.calls.slice(seenCalls)) {
      const { method, ...args } = call;
      const detail =
        'alarm' in args
          ? `${args.side} ${String(args.alarm.intensity)}/${args.alarm.pattern}/${String(args.alarm.durationSeconds)}s`
          : Object.values(args).join(' ');
      trace.push(`${local(clock.now)} ${method} ${detail}`);
    }
    for (const run of scheduler.pythonRuns.slice(seenPython))
      trace.push(`${local(clock.now)} python ${run.script} ${run.side}`);
    for (let index = seenReboots; index < scheduler.reboots.length; index++)
      trace.push(`${local(clock.now)} reboot`);
    seenCalls = driver.calls.length;
    seenPython = scheduler.pythonRuns.length;
    seenReboots = scheduler.reboots.length;
  }
}, 120_000);

// Within one minute the trace lists hardware calls first, then Python runs, then reboots.
const between = (from: string, to: string) => trace.filter((line) => line >= from && line < to);

describe('replay: 8 days, 2026-10-28 to 2026-11-05, across fall back', () => {
  // Derived by hand from the old schedulers for Wednesday 2026-11-04 noon to Thursday noon:
  // primeScheduler (reboot at prime hour - 1, calibration :00 left / :30 right, prime), powerScheduler
  // (on = power + target, off, analysis at off), temperatureScheduler (steps before power-on fall on
  // the next day), alarmScheduler (alarm only with power and alarm enabled, side on).
  test('an ordinary day matches the hand-derived list exactly', () => {
    expect(between('2026-11-04T12:00', '2026-11-05T12:00')).toEqual([
      '2026-11-04T13:00-08:00 reboot',
      '2026-11-04T14:00-08:00 prime ',
      '2026-11-04T14:00-08:00 python calibrate left',
      '2026-11-04T14:30-08:00 python calibrate right',
      '2026-11-04T21:30-08:00 setPower left true',
      '2026-11-04T21:30-08:00 setTargetTemperature left 80',
      '2026-11-04T22:00-08:00 setPower right true',
      '2026-11-04T22:00-08:00 setTargetTemperature right 78',
      '2026-11-04T22:00-08:00 setTargetTemperature left 78',
      '2026-11-05T00:00-08:00 setTargetTemperature right 70',
    ]);
  });

  test('Tuesday night into Wednesday, including the morning, matches the hand-derived list', () => {
    expect(between('2026-11-03T21:00', '2026-11-04T12:00')).toEqual([
      '2026-11-03T21:30-08:00 setPower left true',
      '2026-11-03T21:30-08:00 setTargetTemperature left 80',
      '2026-11-03T22:00-08:00 setPower right true',
      '2026-11-03T22:00-08:00 setTargetTemperature right 78',
      '2026-11-03T22:00-08:00 setTargetTemperature left 78',
      '2026-11-04T00:00-08:00 setTargetTemperature right 70',
      '2026-11-04T02:30-08:00 setTargetTemperature left 74',
      '2026-11-04T06:00-08:00 setPower right false',
      '2026-11-04T06:00-08:00 python analyze right',
      '2026-11-04T06:45-08:00 setTargetTemperature left 84',
      '2026-11-04T07:00-08:00 setAlarm left 80/double/30s',
      '2026-11-04T07:30-08:00 setPower left false',
      '2026-11-04T07:30-08:00 python analyze left',
    ]);
  });

  // The old scheduler fired a 01:30 job twice on this night (observed with node-schedule); plan
  // rule 7.2 fires it once, at the first occurrence (-07:00).
  test('Friday: power schedule off, the step and sleep analysis still run (Friday 2026-10-30)', () => {
    expect(between('2026-10-30T20:00', '2026-10-31T12:00')).toEqual([
      '2026-10-30T22:00-07:00 setPower right true',
      '2026-10-30T22:00-07:00 setTargetTemperature right 78',
      '2026-10-30T23:00-07:00 setTargetTemperature left 75',
      '2026-10-31T00:00-07:00 setTargetTemperature right 70',
      '2026-10-31T06:00-07:00 setPower right false',
      '2026-10-31T06:00-07:00 python analyze right',
      '2026-10-31T07:30-07:00 python analyze left',
    ]);
  });

  test('the fall-back night: the 01:30 step runs once, at the first 01:30', () => {
    expect(between('2026-10-31T20:00', '2026-11-01T14:00')).toEqual([
      '2026-10-31T23:15-07:00 setPower left true',
      '2026-10-31T23:15-07:00 setTargetTemperature left 79',
      '2026-11-01T01:30-07:00 setTargetTemperature left 76',
      '2026-11-01T09:00-08:00 setAlarm left 80/double/30s',
      '2026-11-01T09:00-08:00 python analyze right',
      '2026-11-01T13:00-08:00 reboot',
      '2026-11-01T13:15-08:00 setPower left false',
      '2026-11-01T13:15-08:00 python analyze left',
    ]);
  });

  // The replay starts at 00:00 on 2026-10-28, after that evening's power-on, so the left side
  // is off at the 07:00 alarm. The old executor skipped an alarm on a side that is off; so does this.
  const EXPECTED_SKIP = 'alarm:left:2026-10-28T07:00@2026-10-27';

  test('every planned event ran exactly once; all succeeded except the alarm on a side that was off', () => {
    const planned = planEvents({
      settings,
      schedules: week(),
      biometricsEnabled: true,
      from: localSeconds(START),
      to: localSeconds(END),
    });
    const ledger = scheduler.ledger();
    const ids = (rows: { key: string; at: number }[]) =>
      rows.map((row) => `${row.key}@${String(row.at)}`).sort();
    expect(ids(ledger.map((run) => ({ key: run.jobKey, at: run.fireAt })))).toEqual(ids(planned));
    expect(
      ledger
        .filter((run) => run.status !== 'succeeded')
        .map((run) => [run.jobKey, run.status, run.detail]),
    ).toEqual([[EXPECTED_SKIP, 'skipped', 'side-off']]);
  });

  test('no missing, extra or duplicated hardware calls', () => {
    const planned = planEvents({
      settings,
      schedules: week(),
      biometricsEnabled: true,
      from: localSeconds(START),
      to: localSeconds(END),
    });
    const callsPerEvent = {
      'power-on': 2,
      'power-off': 1,
      'set-temperature': 1,
      alarm: 1,
      prime: 1,
      reboot: 0,
      calibrate: 0,
      'analyze-sleep': 0,
    };
    const expectedCalls = planned
      .filter((event) => event.key !== EXPECTED_SKIP)
      .reduce((count, event) => count + callsPerEvent[event.kind], 0);
    expect(scheduler.driver.calls).toHaveLength(expectedCalls);
    expect(new Set(trace).size).toBe(trace.length);
  });
});
