import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  currentBootSamples,
  systemSamplesBetween,
} from '../../src/db/repositories/systemSamples.ts';
import {
  createSampler,
  readDisk,
  readFlash,
  readMachine,
  SAMPLE_INTERVAL_MS,
  type MachineReadings,
} from '../../src/system/samples.ts';
import { openTestDatabase } from '../support/database.ts';

const DAY = 24 * 60 * 60;

function setup() {
  const { db } = openTestDatabase();
  const clock = { now: 1_793_800_000 };
  const machine: MachineReadings = {
    bootId: 'boot-a',
    uptimeSeconds: 600,
    memAvailableBytes: 200_000_000,
    serverRssBytes: 90_000_000,
    load1m: 0.4,
    diskFreeBytes: 3_000_000_000,
    flashWrittenBytes: 400_000_000,
    flashLifeUsed: 1,
    flashPreEol: 1,
  };
  const counters = { frankenReconnects: 0, statusReadFailures: 0 };
  const sampler = createSampler({
    db,
    now: () => clock.now,
    readMachine: () => machine,
    counters: () => counters,
  });
  return { db, clock, machine, counters, sampler };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('system samples', () => {
  test('a sample on start and every 10 minutes, with the counters at that moment', () => {
    vi.useFakeTimers();
    const { db, clock, counters, sampler } = setup();
    sampler.start();
    counters.statusReadFailures = 2;
    clock.now += SAMPLE_INTERVAL_MS / 1000;
    vi.advanceTimersByTime(SAMPLE_INTERVAL_MS);
    sampler.stop();
    vi.advanceTimersByTime(SAMPLE_INTERVAL_MS);
    const samples = systemSamplesBetween(db, { from: 0, to: clock.now });
    expect(samples.map((sample) => [sample.reason, sample.statusReadFailures])).toEqual([
      ['interval', 0],
      ['interval', 2],
    ]);
  });

  test('the current boot is the latest boot id; its first sample is the one after boot', () => {
    const { db, clock, machine, sampler } = setup();
    sampler.record('interval');
    sampler.record('before-reboot');
    machine.bootId = 'boot-b';
    machine.uptimeSeconds = 60;
    clock.now += 120;
    sampler.record('interval');
    machine.uptimeSeconds = 660;
    machine.serverRssBytes = 120_000_000;
    clock.now += 600;
    sampler.record('interval');
    const boot = currentBootSamples(db);
    expect(boot?.first).toMatchObject({ bootId: 'boot-b', uptimeSeconds: 60 });
    expect(boot?.latest).toMatchObject({ bootId: 'boot-b', serverRssBytes: 120_000_000 });
  });

  test('no samples yet means no current boot', () => {
    expect(currentBootSamples(setup().db)).toBeUndefined();
  });

  test('samples older than 90 days are pruned', () => {
    const { db, clock, sampler } = setup();
    sampler.record('interval');
    clock.now += 90 * DAY + 1;
    sampler.record('interval');
    expect(systemSamplesBetween(db, { from: 0, to: clock.now }).map((sample) => sample.at)).toEqual(
      [clock.now],
    );
  });

  test('a failed sample on the timer is logged and does not stop the next one', () => {
    vi.useFakeTimers();
    const { db } = openTestDatabase();
    let calls = 0;
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const sampler = createSampler({
      db,
      now: () => 1_793_800_000,
      readMachine: () => {
        calls++;
        throw new Error('statfs failed');
      },
      counters: () => ({ frankenReconnects: 0, statusReadFailures: 0 }),
    });
    sampler.start();
    vi.advanceTimersByTime(SAMPLE_INTERVAL_MS);
    sampler.stop();
    expect(calls).toBe(2);
    expect(errors).toHaveBeenCalledTimes(2);
    errors.mockRestore();
  });

  describe('readFlash', () => {
    // /persistent on a Pod 4: device 179:8 is mmcblk0p8, a partition of the eMMC mmcblk0.
    const POD_DEV = (179 << 8) | 8;
    const STAT =
      '   14557     2913   752012     7728     7732     6606   343976    14719        0\n';
    let sys: string;

    /** A sysfs with the disk, its partition and /sys/dev/block/179:8 pointing at the partition. */
    function fakeSysfs(device: { lifeTime?: string; preEol?: string }) {
      sys = mkdtempSync(path.join(tmpdir(), 'sysfs-'));
      const disk = path.join(sys, 'devices/mmc0/block/mmcblk0');
      mkdirSync(path.join(disk, 'mmcblk0p8'), { recursive: true });
      mkdirSync(path.join(disk, 'device'));
      mkdirSync(path.join(sys, 'dev/block'), { recursive: true });
      writeFileSync(path.join(disk, 'stat'), STAT);
      writeFileSync(path.join(disk, 'mmcblk0p8/stat'), '1 2 3 4 5 6 99 8 9\n');
      writeFileSync(path.join(disk, 'mmcblk0p8/partition'), '8\n');
      if (device.lifeTime) writeFileSync(path.join(disk, 'device/life_time'), device.lifeTime);
      if (device.preEol) writeFileSync(path.join(disk, 'device/pre_eol_info'), device.preEol);
      symlinkSync(path.join(disk, 'mmcblk0p8'), path.join(sys, 'dev/block/179:8'));
    }

    afterEach(() => {
      rmSync(sys, { recursive: true, force: true });
    });

    test("reads the whole eMMC's writes and its worse wear estimate", () => {
      fakeSysfs({ lifeTime: '0x02 0x03\n', preEol: '0x01\n' });
      expect(readFlash(POD_DEV, sys)).toEqual({
        flashWrittenBytes: 343_976 * 512,
        flashLifeUsed: 3,
        flashPreEol: 1,
      });
    });

    test('a disk without eMMC wear files has writes and no wear', () => {
      fakeSysfs({});
      expect(readFlash(POD_DEV, sys)).toEqual({
        flashWrittenBytes: 343_976 * 512,
        flashLifeUsed: null,
        flashPreEol: null,
      });
    });

    test('a device with no disk behind it has no flash readings', () => {
      fakeSysfs({});
      expect(readFlash((0 << 8) | 42, sys)).toEqual({
        flashWrittenBytes: null,
        flashLifeUsed: null,
        flashPreEol: null,
      });
    });
  });

  test('readMachine reads this machine', () => {
    const machine = readMachine(import.meta.dirname);
    expect(machine.bootId).not.toBe('');
    expect(machine.uptimeSeconds).toBeGreaterThan(0);
    expect(machine.memAvailableBytes).toBeGreaterThan(0);
    expect(machine.diskFreeBytes).toBeGreaterThan(0);
  });

  test('readDisk reads the partition size and what is free on it', () => {
    const disk = readDisk(import.meta.dirname);
    expect(disk.freeBytes).toBeGreaterThan(0);
    expect(disk.totalBytes).toBeGreaterThan(disk.freeBytes);
  });
});
