import { expect, test } from 'vitest';
import { movementLevels } from './movementLevels.ts';

const START = 1_762_300_800; // a whole minute
const record = (minute: number, totalMovement: number, second = 0) => ({
  id: minute,
  side: 'left' as const,
  timestamp: START + minute * 60 + second,
  totalMovement,
});

test('thresholds at 200 and 900 use the highest value in each minute', () => {
  const points = movementLevels([
    record(0, 199),
    record(20, 150),
    record(20, 200, 30),
    record(40, 899),
    record(60, 900),
  ]);
  expect(points).toHaveLength(61);
  expect(points[0]).toEqual({ time: START, level: 1 });
  expect(points[20]?.level).toBe(2);
  expect(points[40]?.level).toBe(2);
  expect(points[60]?.level).toBe(3);
  // A minute with no record is Low.
  expect(points[10]?.level).toBe(1);
});

test('Medium and High widen to 5 minutes either side; Low does not', () => {
  const levels = movementLevels([record(0, 0), record(20, 950), record(40, 0)]).map(
    (point) => point.level,
  );
  expect(levels.slice(14, 27)).toEqual([1, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 1]);
});

test('no records, no points', () => {
  expect(movementLevels([])).toEqual([]);
});
