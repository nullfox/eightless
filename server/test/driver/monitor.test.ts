import { afterEach, describe, expect, test, vi } from 'vitest';
import { FakeDriver } from '../../src/driver/fake/fakeDriver.ts';
import { DriverMonitor, type MonitorEvent } from '../../src/driver/monitor.ts';

function setup() {
  const driver = new FakeDriver(() => 1_000);
  const monitor = new DriverMonitor({ driver, intervalMs: () => 2_000, now: () => 1_000 });
  const events: MonitorEvent[] = [];
  monitor.subscribe((event) => events.push(event));
  return {
    driver,
    monitor,
    events,
    gestures: () => events.filter((event) => event.kind === 'gesture'),
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('DriverMonitor', () => {
  test('emits status every poll and a gesture when a counter changes', async () => {
    const { driver, monitor, events, gestures } = setup();
    await monitor.pollOnce();
    driver.tap('left', 'doubleTap');
    await monitor.pollOnce();
    await monitor.pollOnce();
    expect(events.filter((event) => event.kind === 'status')).toHaveLength(3);
    expect(gestures()).toEqual([{ kind: 'gesture', side: 'left', gesture: 'doubleTap' }]);
  });

  test('the first poll is a baseline: existing counters are not gestures', async () => {
    const { driver, monitor, gestures } = setup();
    driver.tap('right', 'quadTap');
    await monitor.pollOnce();
    expect(gestures()).toEqual([]);
  });

  test('a failed poll is reported in state and retried at the next interval', async () => {
    vi.useFakeTimers();
    const { driver, monitor } = setup();
    driver.failNext(new Error('Franken did not connect'));
    monitor.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(monitor.state()).toEqual({
      kind: 'failed',
      since: 1_000,
      reason: 'Franken did not connect',
    });
    expect(monitor.failedPollCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(monitor.state()).toEqual({ kind: 'healthy', since: 1_000, lastPollAt: 1_000 });
    expect(monitor.failedPollCount()).toBe(1);
    monitor.stop();
  });
});
