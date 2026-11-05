import type { DailySchedule, Schedules } from '@free-sleep/shared';
import { describe, expect, test } from 'vitest';
import {
  isWithinPowerWindow,
  nextStep,
  nightOrder,
  nightBlocks,
  sameContent,
  scheduleIssues,
  tonightDay,
} from './scheduleRules.ts';

const night = (overrides: Partial<DailySchedule> = {}): DailySchedule => ({
  temperatures: { '06:00': 75, '23:00': 70, '02:00': 68 },
  alarm: {
    time: '06:30',
    enabled: true,
    vibrationIntensity: 50,
    vibrationPattern: 'rise',
    duration: 30,
    alarmTemperature: 80,
  },
  power: { on: '22:00', off: '07:00', onTemperature: 82, enabled: true },
  ...overrides,
});

// Every day its own copy, so a test can change one day.
const week = (schedule: DailySchedule): Schedules => {
  const side = () => ({
    sunday: structuredClone(schedule),
    monday: structuredClone(schedule),
    tuesday: structuredClone(schedule),
    wednesday: structuredClone(schedule),
    thursday: structuredClone(schedule),
    friday: structuredClone(schedule),
    saturday: structuredClone(schedule),
  });
  return { left: side(), right: side() };
};

describe('schedule rules', () => {
  test('steps run in night order, after power-on first', () => {
    expect(nightOrder(night()).map(([time]) => time)).toEqual(['23:00', '02:00', '06:00']);
  });

  test('the power window wraps past midnight', () => {
    const { power } = night();
    expect(isWithinPowerWindow('23:30', power)).toBe(true);
    expect(isWithinPowerWindow('06:59', power)).toBe(true);
    expect(isWithinPowerWindow('12:00', power)).toBe(false);
  });

  test('a new step comes an hour after the last one', () => {
    expect(nextStep(night())).toEqual({ time: '07:00', temperatureF: 70 });
    expect(nextStep(night({ temperatures: {} }))).toEqual({ time: '23:00', temperatureF: 70 });
  });

  test('key order does not make a document differ', () => {
    expect(
      sameContent({ first: 1, second: { inner: 2 } }, { second: { inner: 2 }, first: 1 }),
    ).toBe(true);
    expect(sameContent({ first: 1 }, { first: 2 })).toBe(false);
  });

  test('equal power times are an issue on any day; a late alarm only on changed days', () => {
    const saved = week(night({ alarm: { ...night().alarm, time: '08:00' } }));
    expect(scheduleIssues(saved, saved)).toEqual([]);

    const draft = structuredClone(saved);
    draft.right.friday.power.off = '22:00';
    draft.left.monday.temperatures['01:00'] = 70;
    expect(scheduleIssues(draft, saved)).toEqual([
      {
        side: 'left',
        day: 'monday',
        field: 'alarm',
        message: 'The alarm must be before power off.',
      },
      {
        side: 'right',
        day: 'friday',
        field: 'power',
        message: 'Power on and off must be different times.',
      },
    ]);
  });

  test('before noon it is still last night', () => {
    // 2026-11-04 is a Wednesday.
    expect(tonightDay(Date.parse('2026-11-04T09:00:00-08:00'), 'America/Los_Angeles')).toBe(
      'tuesday',
    );
    expect(tonightDay(Date.parse('2026-11-04T13:00:00-08:00'), 'America/Los_Angeles')).toBe(
      'wednesday',
    );
  });

  test('night blocks run from power-on to power-off and drop steps outside the window', () => {
    // 22:00 to 07:00 is 540 minutes; 12:00 is after power-off, 07:00 is power-off itself.
    const schedule = night({
      temperatures: { '23:00': 70, '12:00': 90, '06:00': 75, '07:00': 60 },
    });
    expect(nightBlocks(schedule)).toEqual([
      { time: '22:00', temperatureF: 82, minutes: 60, percent: (60 / 540) * 100 },
      { time: '23:00', temperatureF: 70, minutes: 420, percent: (420 / 540) * 100 },
      { time: '06:00', temperatureF: 75, minutes: 60, percent: (60 / 540) * 100 },
    ]);
  });

  test('a step at power-on replaces the start temperature', () => {
    const schedule = night({ temperatures: { '22:00': 65 } });
    expect(nightBlocks(schedule)).toEqual([
      { time: '22:00', temperatureF: 65, minutes: 540, percent: 100 },
    ]);
  });

  test('no blocks when power on and off are the same time', () => {
    const schedule = night();
    schedule.power.off = schedule.power.on;
    expect(nightBlocks(schedule)).toEqual([]);
  });
});
