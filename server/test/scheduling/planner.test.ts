import { DAYS_OF_WEEK, type Schedules, type Settings } from '@free-sleep/shared';
import { DateTime } from 'luxon';
import { describe, expect, test } from 'vitest';
import { localInstant } from '../../src/scheduling/localTime.ts';
import { planEvents, type PlanInput } from '../../src/scheduling/planner.ts';
import {
  localSeconds,
  night,
  scheduleWeek,
  settingsIn,
  ZONE,
} from '../support/scheduleFixtures.ts';

const iso = (seconds: number) =>
  DateTime.fromSeconds(seconds, { zone: ZONE }).toFormat("yyyy-MM-dd'T'HH:mm:ssZZ");

function plan(overrides: Partial<Omit<PlanInput, 'from' | 'to'>> & { from: string; to: string }) {
  const { from, to, ...rest } = overrides;
  return planEvents({
    settings: settingsIn(),
    schedules: scheduleWeek(),
    biometricsEnabled: false,
    ...rest,
    from: localSeconds(from),
    to: localSeconds(to),
  });
}
const summary = (events: ReturnType<typeof planEvents>) =>
  events.map((event) => `${iso(event.at)} ${event.kind}${'side' in event ? ` ${event.side}` : ''}`);

describe('localInstant (DST rules)', () => {
  test('an ordinary time', () => {
    expect(localInstant({ year: 2026, month: 11, day: 2 }, '21:30', ZONE)).toBe(
      localSeconds('2026-11-02T21:30'),
    );
  });

  test('a time skipped by spring forward fires at the first valid instant after the gap', () => {
    // 02:30 does not exist on 2026-03-08 in Los Angeles; the clock jumps 02:00 -> 03:00.
    expect(
      new Date(localInstant({ year: 2026, month: 3, day: 8 }, '02:30', ZONE) * 1000).toISOString(),
    ).toBe('2026-03-08T10:00:00.000Z');
  });

  test('a time repeated by fall back fires at the first occurrence', () => {
    expect(
      new Date(localInstant({ year: 2026, month: 11, day: 1 }, '01:30', ZONE) * 1000).toISOString(),
    ).toBe('2026-11-01T08:30:00.000Z');
  });

  test('southern-hemisphere and UTC zones', () => {
    expect(
      new Date(
        localInstant({ year: 2026, month: 10, day: 4 }, '02:30', 'Australia/Sydney') * 1000,
      ).toISOString(),
    ).toBe('2026-10-03T16:00:00.000Z');
    expect(localInstant({ year: 2026, month: 6, day: 1 }, '00:00', 'UTC')).toBe(
      Date.UTC(2026, 5, 1) / 1000,
    );
  });
});

describe('planEvents', () => {
  test('one night, with steps and alarm before power-on landing on the next day', () => {
    // 2026-11-02 is a Monday.
    expect(summary(plan({ from: '2026-11-02T12:00', to: '2026-11-03T12:00' }))).toEqual([
      '2026-11-02T21:30:00-08:00 power-on left',
      '2026-11-02T22:00:00-08:00 set-temperature left',
      '2026-11-03T02:30:00-08:00 set-temperature left',
      '2026-11-03T06:45:00-08:00 set-temperature left',
      '2026-11-03T07:00:00-08:00 alarm left',
      '2026-11-03T07:30:00-08:00 power-off left',
    ]);
  });

  test('only Monday scheduled: its after-midnight steps, alarm and power-off land on Tuesday', () => {
    const schedules = scheduleWeek(
      night({ power: { ...night().power, enabled: false }, temperatures: {} }),
    );
    schedules.left.monday = night();
    const events = plan({ schedules, from: '2026-11-02T00:00', to: '2026-11-04T00:00' });
    expect(events.map((event) => `${iso(event.at)} ${event.key}`)).toEqual([
      '2026-11-02T21:30:00-08:00 power-on:left:2026-11-02T21:30@2026-11-02',
      '2026-11-02T22:00:00-08:00 set-temperature:left:2026-11-02T22:00@2026-11-02',
      '2026-11-03T02:30:00-08:00 set-temperature:left:2026-11-03T02:30@2026-11-02',
      '2026-11-03T06:45:00-08:00 set-temperature:left:2026-11-03T06:45@2026-11-02',
      '2026-11-03T07:00:00-08:00 alarm:left:2026-11-03T07:00@2026-11-02',
      '2026-11-03T07:30:00-08:00 power-off:left:2026-11-03T07:30@2026-11-02',
    ]);
  });

  test('the window is (from, to]', () => {
    const events = plan({ from: '2026-11-02T21:30', to: '2026-11-02T22:00' });
    expect(summary(events)).toEqual(['2026-11-02T22:00:00-08:00 set-temperature left']);
  });

  test('payloads carry the schedule values', () => {
    const [powerOn, , , , alarm] = plan({ from: '2026-11-02T12:00', to: '2026-11-03T12:00' });
    expect(powerOn).toMatchObject({
      kind: 'power-on',
      temperatureF: 80,
      key: 'power-on:left:2026-11-02T21:30@2026-11-02',
    });
    expect(alarm).toMatchObject({
      kind: 'alarm',
      vibrationIntensity: 80,
      vibrationPattern: 'double',
      durationSeconds: 30,
    });
  });

  test('steps still run with the power schedule off; the alarm does not', () => {
    const schedules = scheduleWeek(
      night({ power: { on: '21:30', off: '07:30', enabled: false, onTemperature: 80 } }),
    );
    expect(summary(plan({ schedules, from: '2026-11-02T12:00', to: '2026-11-03T12:00' }))).toEqual([
      '2026-11-02T22:00:00-08:00 set-temperature left',
      '2026-11-03T02:30:00-08:00 set-temperature left',
      '2026-11-03T06:45:00-08:00 set-temperature left',
    ]);
  });

  test('a side in away mode gets nothing', () => {
    const settings = settingsIn();
    settings.left.awayMode = true;
    expect(plan({ settings, from: '2026-11-02T12:00', to: '2026-11-03T12:00' })).toEqual([]);
  });

  test('paused temperature schedules skip steps until the override expires', () => {
    const settings = settingsIn();
    settings.left.scheduleOverrides.temperatureSchedules = {
      disabled: true,
      expiresAt: '2026-11-03T03:00:00-08:00',
    };
    const kinds = summary(plan({ settings, from: '2026-11-02T12:00', to: '2026-11-03T12:00' }));
    expect(kinds.filter((line) => line.includes('set-temperature'))).toEqual([
      '2026-11-03T06:45:00-08:00 set-temperature left',
    ]);
  });

  test("an alarm moved later replaces the scheduled alarm, with that weekday's vibration", () => {
    const settings = settingsIn();
    // As the UI writes it: the new time on the target day, plus 2 minutes.
    settings.left.scheduleOverrides.alarm = {
      disabled: false,
      timeOverride: '07:45',
      expiresAt: '2026-11-03T07:47:00-08:00',
    };
    const alarms = plan({ settings, from: '2026-11-02T12:00', to: '2026-11-03T12:00' }).filter(
      (event) => event.kind === 'alarm',
    );
    expect(alarms.map((event) => [iso(event.at), event.key])).toEqual([
      ['2026-11-03T07:45:00-08:00', 'alarm-override:left:2026-11-03T07:45'],
    ]);
    expect(alarms[0]).toMatchObject({ vibrationIntensity: 80, durationSeconds: 30 });
  });

  // Upstream free-sleep #76: a Tuesday-morning override read Tuesday's alarm, not Monday night's.
  test("a moved morning alarm uses the vibration of the night it ends, not the calendar day's", () => {
    const settings = settingsIn();
    settings.left.scheduleOverrides.alarm = {
      disabled: false,
      timeOverride: '07:45',
      expiresAt: '2026-11-03T07:47:00-08:00',
    };
    const schedules = scheduleWeek();
    schedules.left.monday.alarm = {
      ...schedules.left.monday.alarm,
      vibrationIntensity: 55,
      duration: 120,
      alarmTemperature: 88,
    };
    schedules.left.tuesday.alarm = {
      ...schedules.left.tuesday.alarm,
      enabled: false,
      vibrationIntensity: 10,
    };
    const alarms = plan({
      settings,
      schedules,
      from: '2026-11-02T12:00',
      to: '2026-11-03T12:00',
    }).filter((event) => event.kind === 'alarm');
    expect(alarms).toHaveLength(1);
    expect(alarms[0]).toMatchObject({
      at: localSeconds('2026-11-03T07:45'),
      vibrationIntensity: 55,
      durationSeconds: 120,
      // Autopilot's pre-wake ceiling comes from this event too.
      alarmTemperatureF: 88,
    });
  });

  test("a moved alarm after that day's power-on uses that day's night", () => {
    const settings = settingsIn();
    settings.left.scheduleOverrides.alarm = {
      disabled: false,
      timeOverride: '23:00',
      expiresAt: '2026-11-03T23:02:00-08:00',
    };
    const schedules = scheduleWeek();
    schedules.left.tuesday.alarm = { ...schedules.left.tuesday.alarm, vibrationIntensity: 40 };
    const alarms = plan({
      settings,
      schedules,
      from: '2026-11-03T12:00',
      to: '2026-11-04T00:00',
    }).filter((event) => event.kind === 'alarm');
    expect(alarms).toHaveLength(1);
    expect(alarms[0]).toMatchObject({
      at: localSeconds('2026-11-03T23:00'),
      vibrationIntensity: 40,
    });
  });

  test("a moved alarm whose night has its alarm off uses the next night's alarm that is on", () => {
    const settings = settingsIn();
    settings.left.scheduleOverrides.alarm = {
      disabled: false,
      timeOverride: '07:45',
      expiresAt: '2026-11-03T07:47:00-08:00',
    };
    const schedules = scheduleWeek();
    for (const weekday of DAYS_OF_WEEK) {
      schedules.left[weekday].alarm = { ...schedules.left[weekday].alarm, enabled: false };
    }
    // Monday night owns the moved alarm but its alarm is off; Thursday's is the next one on.
    schedules.left.thursday.alarm = {
      ...schedules.left.thursday.alarm,
      enabled: true,
      vibrationIntensity: 65,
      duration: 90,
      alarmTemperature: 84,
    };
    schedules.left.sunday.alarm = { ...schedules.left.sunday.alarm, enabled: true, duration: 15 };
    const alarms = plan({
      settings,
      schedules,
      from: '2026-11-02T12:00',
      to: '2026-11-03T12:00',
    }).filter((event) => event.kind === 'alarm');
    expect(alarms).toHaveLength(1);
    expect(alarms[0]).toMatchObject({
      at: localSeconds('2026-11-03T07:45'),
      vibrationIntensity: 65,
      durationSeconds: 90,
      alarmTemperatureF: 84,
    });
  });

  test('a moved alarm with no alarm on all week keeps the night it ends', () => {
    const settings = settingsIn();
    settings.left.scheduleOverrides.alarm = {
      disabled: false,
      timeOverride: '07:45',
      expiresAt: '2026-11-03T07:47:00-08:00',
    };
    const schedules = scheduleWeek(night({ alarm: { ...night().alarm, enabled: false } }));
    schedules.left.monday.alarm = { ...schedules.left.monday.alarm, duration: 45 };
    const alarms = plan({
      settings,
      schedules,
      from: '2026-11-02T12:00',
      to: '2026-11-03T12:00',
    }).filter((event) => event.kind === 'alarm');
    expect(alarms.map((event) => [event.at, event.durationSeconds])).toEqual([
      [localSeconds('2026-11-03T07:45'), 45],
    ]);
  });

  // The old server rang twice here: the override expires before the scheduled time.
  test('an alarm moved earlier replaces that morning’s scheduled alarm, not the next one', () => {
    const settings = settingsIn();
    settings.left.scheduleOverrides.alarm = {
      disabled: false,
      timeOverride: '06:15',
      expiresAt: '2026-11-03T06:17:00-08:00',
    };
    const alarms = plan({ settings, from: '2026-11-02T12:00', to: '2026-11-04T12:00' }).filter(
      (event) => event.kind === 'alarm',
    );
    expect(alarms.map((event) => iso(event.at))).toEqual([
      '2026-11-03T06:15:00-08:00',
      '2026-11-04T07:00:00-08:00',
    ]);
  });

  test('"skip tonight" removes the scheduled alarm and adds none', () => {
    const settings = settingsIn();
    settings.left.scheduleOverrides.alarm = {
      disabled: true,
      timeOverride: '',
      expiresAt: '2026-11-03T07:02:00-08:00',
    };
    const events = plan({ settings, from: '2026-11-02T12:00', to: '2026-11-04T12:00' });
    expect(events.filter((event) => event.kind === 'alarm').map((event) => iso(event.at))).toEqual([
      '2026-11-04T07:00:00-08:00',
    ]);
  });

  test('daily priming brings the reboot an hour earlier and calibration on the hour and half hour', () => {
    const settings = settingsIn();
    settings.primePodDaily = { enabled: true, time: '14:20' };
    const events = plan({
      settings,
      schedules: scheduleWeek(
        night({ power: { ...night().power, enabled: false }, temperatures: {} }),
      ),
      biometricsEnabled: true,
      from: '2026-11-02T00:00',
      to: '2026-11-03T00:00',
    });
    expect(summary(events)).toEqual([
      // Sleep analysis runs at each side's power-off time even with the power schedule off.
      '2026-11-02T07:30:00-08:00 analyze-sleep left',
      '2026-11-02T09:00:00-08:00 analyze-sleep right',
      '2026-11-02T13:20:00-08:00 reboot',
      '2026-11-02T14:00:00-08:00 calibrate left',
      '2026-11-02T14:20:00-08:00 prime',
      '2026-11-02T14:30:00-08:00 calibrate right',
    ]);
  });

  test('holding the baseline drops calibration but keeps the reboot and prime', () => {
    const settings = settingsIn();
    settings.primePodDaily = { enabled: true, time: '14:20' };
    settings.holdCapBaseline = true;
    const events = plan({
      settings,
      schedules: scheduleWeek(
        night({ power: { ...night().power, enabled: false }, temperatures: {} }),
      ),
      biometricsEnabled: true,
      from: '2026-11-02T00:00',
      to: '2026-11-03T00:00',
    });
    expect(summary(events)).toEqual([
      // Sleep analysis runs at each side's power-off time even with the power schedule off.
      '2026-11-02T07:30:00-08:00 analyze-sleep left',
      '2026-11-02T09:00:00-08:00 analyze-sleep right',
      '2026-11-02T13:20:00-08:00 reboot',
      '2026-11-02T14:20:00-08:00 prime',
    ]);
  });

  test('with priming off, calibration still runs at the priming time; prime and reboot do not', () => {
    const settings = settingsIn();
    settings.primePodDaily = { enabled: false, time: '14:20' };
    const events = plan({
      settings,
      biometricsEnabled: true,
      from: '2026-11-02T00:00',
      to: '2026-11-03T00:00',
    });
    expect(
      summary(events.filter((event) => ['prime', 'reboot', 'calibrate'].includes(event.kind))),
    ).toEqual([
      '2026-11-02T14:00:00-08:00 calibrate left',
      '2026-11-02T14:30:00-08:00 calibrate right',
    ]);
  });

  test('with priming off and biometrics off, nothing daily is scheduled', () => {
    const settings = settingsIn();
    settings.primePodDaily = { enabled: false, time: '14:20' };
    const events = plan({ settings, from: '2026-11-02T00:00', to: '2026-11-03T00:00' });
    expect(events.some((event) => ['prime', 'reboot', 'calibrate'].includes(event.kind))).toBe(
      false,
    );
  });

  test('priming in the 00:xx hour schedules no reboot (the old scheduler computed hour -1)', () => {
    const settings = settingsIn();
    settings.primePodDaily = { enabled: true, time: '00:30' };
    const events = plan({ settings, from: '2026-11-02T00:00', to: '2026-11-03T00:00' });
    expect(events.filter((event) => event.kind === 'reboot')).toEqual([]);
    expect(events.filter((event) => event.kind === 'prime')).toHaveLength(1);
  });

  test('biometrics adds sleep analysis at each power-off time, with or without a power schedule', () => {
    const events = plan({
      biometricsEnabled: true,
      from: '2026-11-02T12:00',
      to: '2026-11-03T12:00',
    });
    // The right side keeps the defaults: power schedule off, power-off time 09:00.
    expect(summary(events.filter((event) => event.kind === 'analyze-sleep'))).toEqual([
      '2026-11-03T07:30:00-08:00 analyze-sleep left',
      '2026-11-03T09:00:00-08:00 analyze-sleep right',
    ]);
  });

  test.each([
    ['spring forward', '2026-03-07T12:00', '2026-03-08T12:00'],
    ['fall back', '2026-10-31T12:00', '2026-11-01T12:00'],
  ])('%s night: every event exactly once', (_name, from, to) => {
    const schedules = scheduleWeek(
      night({ temperatures: { '22:00': 78, '01:30': 76, '02:30': 74, '06:45': 84 } }),
    );
    const events = plan({ schedules, from, to });
    expect(events.map((event) => event.kind)).toEqual([
      'power-on',
      'set-temperature',
      'set-temperature',
      'set-temperature',
      'set-temperature',
      'alarm',
      'power-off',
    ]);
    expect(new Set(events.map((event) => event.key)).size).toBe(events.length);
  });

  test('is deterministic', () => {
    const input = { from: '2026-11-02T00:00', to: '2026-11-09T00:00' };
    expect(plan(input)).toEqual(plan(input));
  });
});

describe('planEvents properties over random valid schedules (7 days)', () => {
  // Small seeded generator so failures reproduce.
  function random(seed: number) {
    let state = seed;
    return () => {
      state = (state * 1103515245 + 12345) % 2147483648;
      return state / 2147483648;
    };
  }
  const time = (next: () => number) =>
    `${String(Math.floor(next() * 24)).padStart(2, '0')}:${String(Math.floor(next() * 60)).padStart(2, '0')}`;

  function randomInput(seed: number): { settings: Settings; schedules: Schedules } {
    const next = random(seed);
    const settings = settingsIn();
    settings.primePodDaily = { enabled: next() > 0.5, time: time(next) };
    const schedules = scheduleWeek();
    for (const side of ['left', 'right'] as const) {
      for (const day of DAYS_OF_WEEK) {
        const on = time(next);
        let off = time(next);
        if (on === off) off = on === '00:00' ? '00:01' : '00:00';
        const temperatures = Object.fromEntries(
          Array.from({ length: Math.floor(next() * 5) }, () => [
            time(next),
            55 + Math.floor(next() * 56),
          ]),
        );
        schedules[side][day] = {
          temperatures,
          power: { on, off, enabled: next() > 0.3, onTemperature: 55 + Math.floor(next() * 56) },
          alarm: {
            time: time(next),
            vibrationIntensity: 1 + Math.floor(next() * 100),
            vibrationPattern: 'rise',
            duration: 10,
            enabled: next() > 0.5,
            alarmTemperature: 80,
          },
        };
      }
    }
    return { settings, schedules };
  }

  test.each(Array.from({ length: 40 }, (_, index) => index + 1))(
    'seed %i: keys are unique and each event sits on its stated local date',
    (seed) => {
      const { settings, schedules } = randomInput(seed);
      // A week spanning the 2026 fall-back transition.
      const events = planEvents({
        settings,
        schedules,
        biometricsEnabled: true,
        from: localSeconds('2026-10-28T00:00'),
        to: localSeconds('2026-11-04T00:00'),
      });
      expect(new Set(events.map((event) => event.key)).size).toBe(events.length);
      for (const event of events) {
        const statedDate = event.key.split(':').slice(2).join(':').slice(0, 10);
        expect(
          DateTime.fromSeconds(event.at, { zone: ZONE }).toFormat('yyyy-MM-dd'),
          event.key,
        ).toBe(statedDate);
      }
    },
  );
});
