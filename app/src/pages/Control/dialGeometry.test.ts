import { TEMPERATURE_F } from '@free-sleep/shared';
import { describe, expect, test } from 'vitest';
import { angleToValue, pointAt, polarOf, valueToAngle } from './dialGeometry.ts';

describe('dial geometry', () => {
  test('the range maps onto the arc and back', () => {
    const range = Array.from(
      { length: TEMPERATURE_F.max - TEMPERATURE_F.min + 1 },
      (_, index) => TEMPERATURE_F.min + index,
    );
    for (const temperature of range) {
      expect(angleToValue(valueToAngle(temperature))).toBe(temperature);
    }
  });

  test('the minimum is bottom-left, the middle at the top, the maximum bottom-right', () => {
    const min = pointAt(valueToAngle(TEMPERATURE_F.min));
    const max = pointAt(valueToAngle(TEMPERATURE_F.max));
    const top = polarOf(150, 0);
    expect(min.x).toBeLessThan(150);
    expect(min.y).toBeGreaterThan(150);
    expect(max.x).toBeGreaterThan(150);
    expect(max.y).toBeGreaterThan(150);
    expect(angleToValue(top.angle)).toBe(83);
  });

  test('a point in the gap at the bottom snaps to the nearer end', () => {
    expect(angleToValue(polarOf(140, 290).angle)).toBe(TEMPERATURE_F.min);
    expect(angleToValue(polarOf(160, 290).angle)).toBe(TEMPERATURE_F.max);
  });
});
