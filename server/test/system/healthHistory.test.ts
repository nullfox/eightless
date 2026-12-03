import { describe, expect, test } from 'vitest';
import { addHealthChecks, healthChecksAround } from '../../src/db/repositories/healthChecks.ts';
import { addSystemSample } from '../../src/db/repositories/systemSamples.ts';
import {
  buildHealthHistory,
  createHealthRecorder,
  loadHealthHistory,
} from '../../src/system/healthHistory.ts';
import { openTestDatabase } from '../support/database.ts';

const HOUR = 3600;
const FROM = 1_000_000;
const TO = FROM + 24 * HOUR;
/** A system sample every 10 minutes across the whole window: the server never stopped. */
const everyTenMinutes = Array.from({ length: 24 * 6 + 1 }, (_, index) => FROM + index * 600);

const row = (
  at: number,
  component: string,
  status: 'ok' | 'degraded' | 'failed',
  message = '',
) => ({
  at,
  component,
  status,
  message,
});

describe('buildHealthHistory', () => {
  test('a component that never changed is one ok span over the whole window', () => {
    const history = buildHealthHistory({
      rows: [row(FROM - 5 * HOUR, 'http', 'ok')],
      sampleTimes: everyTenMinutes,
      from: FROM,
      to: TO,
    });
    expect(history.strips).toEqual([
      { component: 'http', segments: [{ from: FROM, to: TO, status: 'ok', message: '' }] },
    ]);
    expect(history.incidents).toEqual([]);
  });

  test('a failure and its recovery are one closed incident with its message', () => {
    const history = buildHealthHistory({
      rows: [
        row(FROM - HOUR, 'driver', 'ok'),
        row(FROM + 2 * HOUR, 'driver', 'failed', 'Franken did not connect'),
        row(FROM + 3 * HOUR, 'driver', 'ok'),
      ],
      sampleTimes: everyTenMinutes,
      from: FROM,
      to: TO,
    });
    expect(history.strips[0]?.segments.map((segment) => segment.status)).toEqual([
      'ok',
      'failed',
      'ok',
    ]);
    expect(history.incidents).toEqual([
      {
        component: 'driver',
        status: 'failed',
        message: 'Franken did not connect',
        from: FROM + 2 * HOUR,
        to: FROM + 3 * HOUR,
      },
    ]);
  });

  test('an incident still going on has no end', () => {
    const history = buildHealthHistory({
      rows: [row(FROM - HOUR, 'wifi', 'ok'), row(TO - 600, 'wifi', 'degraded', 'no Wi-Fi')],
      sampleTimes: everyTenMinutes,
      from: FROM,
      to: TO,
    });
    expect(history.incidents).toEqual([
      { component: 'wifi', status: 'degraded', message: 'no Wi-Fi', from: TO - 600, to: null },
    ]);
  });

  test('time with no system samples is unrecorded, not a carried-over status', () => {
    const outage = FROM + 6 * HOUR;
    const samples = everyTenMinutes.filter((at) => at <= outage || at >= outage + 2 * HOUR);
    const history = buildHealthHistory({
      rows: [row(FROM - HOUR, 'http', 'ok')],
      sampleTimes: samples,
      from: FROM,
      to: TO,
    });
    expect(history.strips[0]?.segments).toEqual([
      { from: FROM, to: outage, status: 'ok', message: '' },
      { from: outage, to: outage + 2 * HOUR, status: 'unrecorded', message: '' },
      { from: outage + 2 * HOUR, to: TO, status: 'ok', message: '' },
    ]);
    expect(history.incidents).toEqual([]);
  });

  test('before a component first appears it is unrecorded', () => {
    const history = buildHealthHistory({
      rows: [row(FROM + 10 * HOUR, 'vitals', 'ok')],
      sampleTimes: everyTenMinutes,
      from: FROM,
      to: TO,
    });
    expect(history.strips[0]?.segments.map((segment) => segment.status)).toEqual([
      'unrecorded',
      'ok',
    ]);
  });

  test('incidents are newest first', () => {
    const history = buildHealthHistory({
      rows: [
        row(FROM - HOUR, 'a', 'ok'),
        row(FROM + HOUR, 'a', 'degraded', 'first'),
        row(FROM + 2 * HOUR, 'a', 'ok'),
        row(FROM - HOUR, 'b', 'ok'),
        row(FROM + 5 * HOUR, 'b', 'failed', 'second'),
        row(FROM + 6 * HOUR, 'b', 'ok'),
      ],
      sampleTimes: everyTenMinutes,
      from: FROM,
      to: TO,
    });
    expect(history.incidents.map((incident) => incident.message)).toEqual(['second', 'first']);
  });
});

describe('createHealthRecorder', () => {
  const sample = (at: number) => ({
    at,
    reason: 'interval' as const,
    bootId: 'boot',
    uptimeSeconds: 1,
    memAvailableBytes: 1,
    serverRssBytes: 1,
    load1m: 0,
    diskFreeBytes: 1,
    frankenReconnects: 0,
    statusReadFailures: 0,
    flashWrittenBytes: null,
    flashLifeUsed: null,
    flashPreEol: null,
  });

  test('stores every component at first, then only the ones that changed', () => {
    const { db, close } = openTestDatabase();
    let clock = FROM;
    let driver: 'ok' | 'failed' = 'ok';
    const recorder = createHealthRecorder({
      db,
      now: () => clock,
      health: () => ({
        status: driver,
        components: [
          { name: 'http', status: 'ok', message: 'responding', since: null, lastOutputAt: null },
          { name: 'driver', status: driver, message: driver, since: null, lastOutputAt: null },
        ],
      }),
    });
    recorder.check();
    clock += 60;
    recorder.check();
    expect(healthChecksAround(db, { from: FROM, to: clock })).toHaveLength(2);
    driver = 'failed';
    clock += 60;
    recorder.check();
    const rows = healthChecksAround(db, { from: FROM, to: clock });
    expect(rows).toHaveLength(3);
    expect(rows.at(-1)).toEqual({
      at: clock,
      component: 'driver',
      status: 'failed',
      message: 'failed',
    });
    close();
  });

  test('loadHealthHistory reads rows and samples back from the database', () => {
    const { db, close } = openTestDatabase();
    addHealthChecks(db, [
      row(TO - 2 * HOUR, 'http', 'ok'),
      row(TO - HOUR, 'http', 'failed', 'down'),
    ]);
    for (const at of everyTenMinutes) addSystemSample(db, sample(at));
    const history = loadHealthHistory(db, TO);
    expect(history.incidents).toEqual([
      { component: 'http', status: 'failed', message: 'down', from: TO - HOUR, to: null },
    ]);
    close();
  });
});
