import { expect, test } from 'vitest';
import { temperatureColor } from './temperature.ts';

test('blue below neutral, warm above, nearly grey at neutral, strongest at the ends', () => {
  expect(temperatureColor(55)).toBe('oklch(0.72 0.165 245)');
  expect(temperatureColor(110)).toBe('oklch(0.72 0.165 32)');
  // 79.75 °F is the neutral point: almost no chroma.
  expect(temperatureColor(80)).toMatch(/^oklch\(0\.72 0\.01\d 32\)$/);
  expect(temperatureColor(66, 0.3, 0.55)).toMatch(/^oklch\(0\.3 0\.0\d\d 245\)$/);
});
