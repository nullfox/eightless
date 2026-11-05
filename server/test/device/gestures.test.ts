import type { Tap } from '@free-sleep/shared';
import { describe, expect, test } from 'vitest';
import { defaultSettings } from '../../src/db/defaults.ts';
import { createDeviceService } from '../../src/device/deviceService.ts';
import { gestureAction, handleGesture } from '../../src/device/gestures.ts';
import { FakeDriver } from '../../src/driver/fake/fakeDriver.ts';
import { DriverMonitor } from '../../src/driver/monitor.ts';

const increment = (amount: number): Tap => ({ type: 'temperature', change: 'increment', amount });
const decrement = (amount: number): Tap => ({ type: 'temperature', change: 'decrement', amount });

describe('gestureAction', () => {
  test.each([
    [increment(1), 80, { kind: 'set-target', targetTemperatureF: 81 }],
    [decrement(2), 80, { kind: 'set-target', targetTemperatureF: 78 }],
    [increment(2.5), 80, { kind: 'set-target', targetTemperatureF: 83 }],
    [increment(1), 110, { kind: 'skip', reason: 'at-temperature-limit' }],
    [decrement(3), 56, { kind: 'skip', reason: 'at-temperature-limit' }],
    [
      {
        type: 'alarm',
        behavior: 'dismiss',
        snoozeDuration: 60,
        inactiveAlarmBehavior: 'power',
      } satisfies Tap,
      80,
      { kind: 'skip', reason: 'alarm-taps-not-supported' },
    ],
  ] as const)('%o at %s °F -> %o', (tap, current, action) => {
    expect(gestureAction(tap, current)).toEqual(action);
  });
});

test('a scripted tap on the FakeDriver changes the target as configured (P3-4)', async () => {
  const driver = new FakeDriver(() => 1_000);
  const settings = defaultSettings('user'); // left doubleTap: decrement 1; quadTap: alarm
  const deviceService = createDeviceService({ driver, getSettings: () => settings });
  const monitor = new DriverMonitor({ driver, intervalMs: () => 2_000, now: () => 1_000 });
  const handled: Promise<unknown>[] = [];
  monitor.subscribe((event) => {
    const status = monitor.latest();
    if (event.kind === 'gesture' && status)
      handled.push(handleGesture(event, { settings, status, deviceService }));
  });

  await monitor.pollOnce();
  driver.tap('left', 'doubleTap');
  driver.tap('left', 'quadTap');
  await monitor.pollOnce();

  expect(await Promise.all(handled)).toEqual([
    { kind: 'set-target', targetTemperatureF: 82 },
    { kind: 'skip', reason: 'alarm-taps-not-supported' },
  ]);
  expect((await driver.getStatus()).left.targetTemperatureF).toBe(82);
});
