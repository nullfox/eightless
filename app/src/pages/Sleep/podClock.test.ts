import { expect, test } from 'vitest';
import {
  fromWallClockInput,
  hourOfDay,
  nightDate,
  nightWeekday,
  toWallClockInput,
} from './podClock.ts';

const NEW_YORK = 'America/New_York';
const at = (iso: string) => Date.parse(iso) / 1000;

test('wall-clock strings round-trip in the Pod zone, not the browser zone', () => {
  const epoch = at('2026-11-05T03:15:00Z');
  expect(toWallClockInput(epoch, NEW_YORK)).toBe('2026-11-04T22:15');
  expect(toWallClockInput(epoch, 'Asia/Tokyo')).toBe('2026-11-05T12:15');
  expect(fromWallClockInput('2026-11-04T22:15', NEW_YORK)).toBe(epoch);
});

test('a time skipped when clocks go forward does not exist', () => {
  expect(fromWallClockInput('2026-03-08T02:30', NEW_YORK)).toBeUndefined();
  expect(fromWallClockInput('2026-03-08T03:30', NEW_YORK)).toBe(at('2026-03-08T07:30:00Z'));
  expect(fromWallClockInput('2026-03-08T01:30', NEW_YORK)).toBe(at('2026-03-08T06:30:00Z'));
});

test('a time repeated when clocks go back resolves to the earlier instant', () => {
  expect(fromWallClockInput('2026-11-01T01:30', NEW_YORK)).toBe(at('2026-11-01T05:30:00Z'));
  expect(toWallClockInput(at('2026-11-01T06:30:00Z'), NEW_YORK)).toBe('2026-11-01T01:30');
});

test('rejects text that is not a datetime-local value', () => {
  expect(fromWallClockInput('', NEW_YORK)).toBeUndefined();
  expect(fromWallClockInput('2026-11-04 22:15', NEW_YORK)).toBeUndefined();
});

test('hour of day and the night a time belongs to', () => {
  expect(hourOfDay(at('2026-11-05T03:30:00Z'), NEW_YORK)).toBe(22.5);
  // 2 AM Wednesday counts as Tuesday night; 10 PM Wednesday is Wednesday night.
  expect(nightWeekday(at('2026-11-04T07:00:00Z'), NEW_YORK, 'long')).toBe('Tuesday');
  expect(nightWeekday(at('2026-11-05T03:00:00Z'), NEW_YORK, 'long')).toBe('Wednesday');
  expect(nightDate(at('2026-11-04T07:00:00Z'), NEW_YORK)).toBe('Tue, Nov 3');
});
