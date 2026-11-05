// Pod health samples, to judge from data whether the daily reboot is needed (owner's decision,
// 2026-11-05): every 10 minutes, and once just before each scheduled reboot. Comparing samples
// within one boot shows whether anything gets worse the longer the Pod runs.
import { readFileSync, statfsSync } from 'node:fs';
import os from 'node:os';
import type { SystemSample } from '@free-sleep/shared';
import type { Db } from '../db/connection.ts';
import { addSystemSample, pruneSystemSamples } from '../db/repositories/systemSamples.ts';

export const SAMPLE_INTERVAL_MS = 10 * 60 * 1000;
const RETENTION_SECONDS = 90 * 24 * 60 * 60;

export type MachineReadings = Pick<
  SystemSample,
  'bootId' | 'uptimeSeconds' | 'memAvailableBytes' | 'serverRssBytes' | 'load1m' | 'diskFreeBytes'
>;
export type SampleCounters = Pick<SystemSample, 'frankenReconnects' | 'statusReadFailures'>;

/** This machine now. The boot id is Linux's; elsewhere (a laptop) it is 'local'. */
export function readMachine(dataFolder: string): MachineReadings {
  const disk = statfsSync(dataFolder);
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
    diskFreeBytes: disk.bavail * disk.bsize,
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
