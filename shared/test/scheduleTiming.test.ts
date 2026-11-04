// Ported from tests/scheduling.test.mjs.
import { describe, expect, test } from 'vitest';
import {
  DAYS_OF_WEEK,
  getDayIndexForSchedule,
  isPowerScheduleDurationValid,
} from '../src/index.ts';

describe('isPowerScheduleDurationValid', () => {
  test.each([
    ['22:30', '09:00', true],
    ['21:00', '09:00', true],
    ['21:00', '10:00', true],
    ['21:00', '11:00', true],
    ['23:15', '13:15', true],
    ['23:59', '13:59', true],
    ['06:00', '20:00', true],
    ['00:00', '14:00', true],
    ['23:59', '00:00', true],
    ['06:00', '06:01', true],
    ['21:00', '11:01', true],
    ['23:15', '13:16', true],
    ['06:00', '20:01', true],
    ['06:00', '23:00', true],
    ['21:00', '20:59', true],
    ['00:00', '23:59', true],
    ['21:00', '21:00', false],
    ['', '09:00', false],
    ['21:00', '', false],
    ['24:00', '09:00', false],
    ['21:60', '09:00', false],
  ])(
    '%s → %s is %s (any duration under 24 hours, day or overnight)',
    (powerOn, powerOff, expected) => {
      expect(isPowerScheduleDurationValid(powerOn, powerOff)).toBe(expected);
    },
  );

  test('changing either endpoint revalidates the duration', () => {
    expect(isPowerScheduleDurationValid('23:00', '13:00')).toBe(true);
    expect(isPowerScheduleDurationValid('13:00', '13:00')).toBe(false);
    expect(isPowerScheduleDurationValid('13:00', '12:59')).toBe(true);
  });
});

describe('getDayIndexForSchedule', () => {
  test.each(DAYS_OF_WEEK.map((day, dayIndex) => ({ day, dayIndex })))(
    '$day: power-off, adjustments and alarms follow the start day',
    ({ day, dayIndex }) => {
      const nextDay = (dayIndex + 1) % 7;
      // A 23:15–13:15 schedule includes late-night and next-afternoon events.
      expect(getDayIndexForSchedule(day, '23:15', '23:15')).toBe(dayIndex);
      expect(getDayIndexForSchedule(day, '23:45', '23:15')).toBe(dayIndex);
      for (const time of ['00:00', '06:00', '12:59', '13:00', '13:14', '13:15']) {
        expect(getDayIndexForSchedule(day, time, '23:15'), time).toBe(nextDay);
      }
      // Existing overnight schedules and daytime schedules still resolve correctly.
      expect(getDayIndexForSchedule(day, '09:00', '21:00')).toBe(nextDay);
      expect(getDayIndexForSchedule(day, '08:00', '06:00')).toBe(dayIndex);
      expect(getDayIndexForSchedule(day, '20:00', '06:00')).toBe(dayIndex);
      expect(getDayIndexForSchedule(day, '00:30', '00:00')).toBe(dayIndex);
      expect(getDayIndexForSchedule(day, '14:00', '00:00')).toBe(dayIndex);
      expect(getDayIndexForSchedule(day, '20:59', '21:00')).toBe(nextDay);
    },
  );
});
