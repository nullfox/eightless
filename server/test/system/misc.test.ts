import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { count } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { presenceEvents } from '../../src/db/schema.ts';
import { composeDeviceStatus } from '../../src/device/deviceStatus.ts';
import { FakeDriver } from '../../src/driver/fake/fakeDriver.ts';
import { createPresenceTracker } from '../../src/metrics/presence.ts';
import { listLogFiles, readLogTail } from '../../src/system/logs.ts';
import { checkForUpdate, isNewerVersion } from '../../src/system/version.ts';
import { parseWifiSignal } from '../../src/system/wifi.ts';
import { DeviceStatusSchema } from '@free-sleep/shared';
import { openTestDatabase } from '../support/database.ts';

describe('composeDeviceStatus', () => {
  test('produces the old /api/deviceStatus shape', async () => {
    const driver = new FakeDriver(() => 1_000);
    await driver.setPower('left', true);
    const status = composeDeviceStatus(await driver.getStatus(), {
      hubModel: 'Pod 4',
      serverInfo: { version: '3.0.3', branch: 'main' },
      wifiStrength: 61,
      isAlarmVibrating: (side) => side === 'right',
    });
    expect(DeviceStatusSchema.parse(status)).toEqual(status);
    expect(status).toMatchObject({
      coverVersion: 'Pod 4',
      hubVersion: 'Pod 4',
      waterLevel: 'true',
      wifiStrength: 61,
    });
    expect([status.left.isOn, status.right.isAlarmVibrating]).toEqual([true, true]);
  });
});

describe('wifi', () => {
  test.each([
    ['no:Other:40\nyes:Home:73\n', 73],
    ['yes:My\\:Net:55', 55],
    ['no:Other:40', 0],
    ['', 0],
  ])('%j -> %i', (output, signal) => {
    expect(parseWifiSignal(output)).toBe(signal);
  });
});

describe('presence tracker', () => {
  test('stores a row only on change, refreshes lastUpdatedAt on every reading, and restores the latest at start', () => {
    const clock = { now: 1_000 };
    const { db } = openTestDatabase();
    const tracker = createPresenceTracker({ db, now: () => clock.now });
    expect(tracker.get().left).toEqual({ present: false, lastUpdatedAt: 1_000 });
    clock.now = 1_010;
    tracker.update('left', true);
    clock.now = 1_020;
    tracker.update('left', true);
    expect(tracker.get().left).toEqual({ present: true, lastUpdatedAt: 1_020 });
    expect(db.select({ rows: count() }).from(presenceEvents).get()).toEqual({ rows: 1 });
    expect(createPresenceTracker({ db, now: () => 2_000 }).get().left).toEqual({
      present: true,
      lastUpdatedAt: 1_010,
    });
  });
});

describe('logs', () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'eightless-logs-'));
  writeFileSync(
    path.join(folder, 'free-sleep-stream.log'),
    Array.from({ length: 50_000 }, (_, index) => `line ${String(index)}`).join('\n'),
  );
  writeFileSync(path.join(folder, 'notes.txt'), 'not a log');

  test('lists only log files', async () => {
    expect((await listLogFiles([folder, '/nonexistent'])).map((file) => file.name)).toEqual([
      'free-sleep-stream.log',
    ]);
  });

  test('a large file returns a bounded tail', async () => {
    const tail = await readLogTail([folder], 'free-sleep-stream.log', {
      maxLines: 1000,
      maxBytes: 256 * 1024,
    });
    const lines = tail?.text.split('\n') ?? [];
    expect(lines).toHaveLength(1000);
    expect(lines.at(-1)).toBe('line 49999');
    expect(tail?.truncated).toBe(true);
  });

  test('paths outside the log folders are refused', async () => {
    expect(
      await readLogTail([folder], '../etc/passwd.log', { maxLines: 10, maxBytes: 1024 }),
    ).toBeUndefined();
    expect(
      await readLogTail([folder], 'notes.txt', { maxLines: 10, maxBytes: 1024 }),
    ).toBeUndefined();
  });
});

describe('update check', () => {
  test.each([
    ['3.0.4', '3.0.3', true],
    ['3.0.3', '3.0.3', false],
    ['2.9.9', '3.0.3', false],
    ['3.1', '3.0.3', undefined],
  ])('%s vs %s', (candidate, current, expected) => {
    expect(isNewerVersion(candidate, current)).toBe(expected);
  });

  test('offline is an answer, not an error', async () => {
    const result = await checkForUpdate({
      url: 'https://example.invalid/serverInfo.json',
      current: { version: '3.0.3', branch: 'main' },
      fetch: () => Promise.reject(new Error('getaddrinfo ENOTFOUND')),
      timeoutMs: 100,
    });
    expect(result).toEqual({ latest: undefined, reason: 'getaddrinfo ENOTFOUND' });
  });
});
