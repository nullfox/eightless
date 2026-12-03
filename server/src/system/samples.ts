// Pod health samples, to judge from data whether the daily reboot is needed (owner's decision,
// 2026-11-05): every 10 minutes, and once just before each scheduled reboot. Comparing samples
// within one boot shows whether anything gets worse the longer the Pod runs.
import { existsSync, readFileSync, realpathSync, statfsSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SystemSample } from '@free-sleep/shared';
import type { Db } from '../db/connection.ts';
import { addSystemSample, pruneSystemSamples } from '../db/repositories/systemSamples.ts';

export const SAMPLE_INTERVAL_MS = 10 * 60 * 1000;
const RETENTION_SECONDS = 90 * 24 * 60 * 60;

export type MachineReadings = Pick<
  SystemSample,
  | 'bootId'
  | 'uptimeSeconds'
  | 'memAvailableBytes'
  | 'serverRssBytes'
  | 'load1m'
  | 'diskFreeBytes'
  | 'flashWrittenBytes'
  | 'flashLifeUsed'
  | 'flashPreEol'
>;
type FlashReadings = Pick<SystemSample, 'flashWrittenBytes' | 'flashLifeUsed' | 'flashPreEol'>;

const NO_FLASH: FlashReadings = { flashWrittenBytes: null, flashLifeUsed: null, flashPreEol: null };
/** The kernel counts disk sectors in 512-byte units, whatever the device's own block size. */
const SECTOR_BYTES = 512;

/**
 * The disk that holds device number `dev` (st_dev of a file on it), read from sysfs under `sysRoot`:
 * bytes written since boot, and the eMMC's own wear estimates when the disk is an eMMC.
 * A device with no disk behind it (tmpfs, overlay) gives nulls.
 */
export function readFlash(dev: number, sysRoot: string): FlashReadings {
  // Linux packs st_dev as minor bits 0-7, major bits 8-19, minor bits 20-31.
  const major = Math.floor(dev / 0x100) & 0xfff;
  const minor = (dev & 0xff) | (Math.floor(dev / 0x1000) & 0xfff00);
  const link = path.join(sysRoot, 'dev/block', `${String(major)}:${String(minor)}`);
  if (!existsSync(link)) return NO_FLASH;
  const device = realpathSync(link);
  // A partition's folder sits inside its disk's folder; the wear files belong to the disk.
  const disk = existsSync(path.join(device, 'partition')) ? path.dirname(device) : device;
  // Field 7 of the stat file is sectors written.
  const sectorsWritten = Number(
    readFileSync(path.join(disk, 'stat'), 'utf8').trim().split(/\s+/)[6],
  );
  const lifeFile = path.join(disk, 'device/life_time');
  const preEolFile = path.join(disk, 'device/pre_eol_info');
  return {
    flashWrittenBytes: sectorsWritten * SECTOR_BYTES,
    // Two estimates (type A and type B memory, as hex); the worse one counts.
    flashLifeUsed: existsSync(lifeFile)
      ? Math.max(...readFileSync(lifeFile, 'utf8').trim().split(/\s+/).map(Number))
      : null,
    flashPreEol: existsSync(preEolFile) ? Number(readFileSync(preEolFile, 'utf8').trim()) : null,
  };
}
export type SampleCounters = Pick<SystemSample, 'frankenReconnects' | 'statusReadFailures'>;

/** The partition holding `dataFolder`: bytes free to the server (as df shows them) and its size. */
export function readDisk(dataFolder: string): { freeBytes: number; totalBytes: number } {
  const disk = statfsSync(dataFolder);
  return { freeBytes: disk.bavail * disk.bsize, totalBytes: disk.blocks * disk.bsize };
}

/** This machine now. The boot id is Linux's; elsewhere (a laptop) it is 'local'. */
export function readMachine(dataFolder: string): MachineReadings {
  const [load1m = 0] = os.loadavg();
  return {
    bootId:
      process.platform === 'linux'
        ? readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim()
        : 'local',
    uptimeSeconds: Math.floor(os.uptime()),
    // On Linux, libuv reports MemAvailable (not MemFree).
    memAvailableBytes: os.freemem(),
    serverRssBytes: process.memoryUsage.rss(),
    load1m,
    diskFreeBytes: readDisk(dataFolder).freeBytes,
    ...(process.platform === 'linux' ? readFlash(statSync(dataFolder).dev, '/sys') : NO_FLASH),
  };
}

export type Sampler = {
  record: (reason: SystemSample['reason']) => void;
  start: () => void;
  stop: () => void;
};

export function createSampler(deps: {
  db: Db;
  now: () => number;
  readMachine: () => MachineReadings;
  counters: () => SampleCounters;
}): Sampler {
  let timer: NodeJS.Timeout | undefined;
  const record = (reason: SystemSample['reason']) => {
    const at = deps.now();
    addSystemSample(deps.db, { at, reason, ...deps.readMachine(), ...deps.counters() });
    pruneSystemSamples(deps.db, at - RETENTION_SECONDS);
  };
  // A timer has no caller to report to; a failed sample is logged and the next one tries again.
  const recordInterval = () => {
    try {
      record('interval');
    } catch (error) {
      console.error('System sample failed:', error);
    }
  };
  return {
    record,
    start: () => {
      if (timer) return;
      recordInterval();
      timer = setInterval(recordInterval, SAMPLE_INTERVAL_MS);
    },
    stop: () => {
      clearInterval(timer);
      timer = undefined;
    },
  };
}
