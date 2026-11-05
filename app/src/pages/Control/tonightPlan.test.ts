import { describe, expect, test } from 'vitest';
import { nextPowerEvent, tonightPlan, type UpcomingEvent } from './tonightPlan.ts';

const NOW = 1_800_000_000;
const HOUR = 3600;

const events: UpcomingEvent[] = [
  { key: 'a', at: NOW + HOUR, kind: 'set-temperature', side: 'left', temperatureF: 70 },
  { key: 'b', at: NOW + 2 * HOUR, kind: 'power-on', side: 'right', temperatureF: 82 },
  { key: 'c', at: NOW + 3 * HOUR, kind: 'set-temperature', side: 'right', temperatureF: 86 },
  { key: 'd', at: NOW + 8 * HOUR, kind: 'power-off', side: 'left' },
  { key: 'e', at: NOW + 9 * HOUR, kind: 'power-off', side: 'right' },
  { key: 'f', at: NOW + 10 * HOUR, kind: 'set-temperature', side: 'left', temperatureF: 75 },
];

describe('tonight', () => {
  test('an on side looks for its power-off and the first change before it', () => {
    const { power, change } = nextPowerEvent(events, 'left', true);
    expect(power?.key).toBe('d');
    expect(change?.key).toBe('a');
  });

  test('an off side looks for its power-on only', () => {
    const { power, change } = nextPowerEvent(events, 'right', false);
    expect(power?.key).toBe('b');
    expect(change).toBeUndefined();
  });

  test('an on side runs from now to its power-off', () => {
    expect(tonightPlan(events, 'left', NOW, { isOn: true, targetTemperatureF: 66 })).toEqual({
      start: NOW,
      end: NOW + 8 * HOUR,
      segments: [
        { from: NOW, to: NOW + HOUR, temperatureF: 66 },
        { from: NOW + HOUR, to: NOW + 8 * HOUR, temperatureF: 70 },
      ],
    });
  });

  test('an off side runs from its next power-on within a day', () => {
    expect(tonightPlan(events, 'right', NOW, { isOn: false, targetTemperatureF: 75 })).toEqual({
      start: NOW + 2 * HOUR,
      end: NOW + 9 * HOUR,
      segments: [
        { from: NOW + 2 * HOUR, to: NOW + 3 * HOUR, temperatureF: 82 },
        { from: NOW + 3 * HOUR, to: NOW + 9 * HOUR, temperatureF: 86 },
      ],
    });
    expect(
      tonightPlan(events, 'right', NOW - 23 * HOUR, { isOn: false, targetTemperatureF: 75 }),
    ).toBeUndefined();
  });
});
