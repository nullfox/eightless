// P2-7 and the metrics part of P2-4, against the Prisma-created fixture database.
import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import {
  deleteSleepRecord,
  listMovement,
  listSleepRecords,
  listVitals,
  summarizeVitals,
} from '../../src/db/repositories/metrics.ts';
import { sleepRecords, vitals } from '../../src/db/schema.ts';
import { openTestDatabase, prismaBaselineFile } from '../support/database.ts';

const openFixture = () => openTestDatabase(prismaBaselineFile()).db;

describe('sleep records', () => {
  test('parse the interval JSON Python writes into epoch-second pairs', () => {
    const records = listSleepRecords(openFixture(), { side: 'left' });
    expect(records).toEqual([
      {
        status: 'valid',
        record: {
          id: 1,
          side: 'left',
          enteredBedAt: 1762063800,
          leftBedAt: 1762092300,
          sleepPeriodSeconds: 28200,
          timesExitedBed: 1,
          presentIntervals: [
            [1762063800, 1762074000],
            [1762074300, 1762092300],
          ],
          notPresentIntervals: [[1762074000, 1762074300]],
        },
      },
    ]);
  });

  test('filter to periods overlapping the range', () => {
    const db = openFixture();
    // Left: 1762063800-1762092300; right: 1762065000-1762090200.
    expect(
      listSleepRecords(db, { from: 1762091000 }).map(
        (result) => result.status === 'valid' && result.record.id,
      ),
    ).toEqual([1]);
    expect(
      listSleepRecords(db, { to: 1762064000 }).map(
        (result) => result.status === 'valid' && result.record.id,
      ),
    ).toEqual([1]);
    expect(listSleepRecords(db, {})).toHaveLength(2);
  });

  test.each([
    { column: 'presentIntervals', value: 'not json', reason: 'present_intervals is not JSON' },
    { column: 'notPresentIntervals', value: '[[1762074000]]', reason: 'not_present_intervals:' },
    {
      column: 'presentIntervals',
      value: '[["2026-11-02T06:10:00Z", 1762074000]]',
      reason: 'present_intervals:',
    },
  ] as const)(
    'a malformed $column row is reported invalid with its id, not dropped',
    ({ column, value, reason }) => {
      const db = openFixture();
      db.update(sleepRecords)
        .set({ [column]: value })
        .where(eq(sleepRecords.id, 1))
        .run();
      const results = listSleepRecords(db, {});
      expect(results).toHaveLength(2);
      expect(results[0]).toMatchObject({ status: 'invalid', id: 1 });
      expect(results[0]?.status === 'invalid' && results[0].reason).toContain(reason);
      expect(results[1]?.status).toBe('valid');
    },
  );

  test('delete is idempotent', () => {
    const db = openFixture();
    deleteSleepRecord(db, 1);
    deleteSleepRecord(db, 1);
    expect(listSleepRecords(db, {})).toHaveLength(1);
  });
});

describe('vitals', () => {
  test('list in time order with nullable values as stored', () => {
    const rows = listVitals(openFixture(), { side: 'left' });
    expect(rows.map((row) => [row.timestamp, row.heartRate, row.hrv, row.breathingRate])).toEqual([
      [1762064100, 61, 48, 14],
      [1762064400, 59, 0, 0],
    ]);
  });

  test('summary skips the zeros Python writes for uncomputed HRV and breathing rate', () => {
    expect(summarizeVitals(openFixture(), { side: 'left' })).toEqual({
      avgHeartRate: 60,
      minHeartRate: 59,
      maxHeartRate: 61,
      avgHRV: 48,
      avgBreathingRate: 14,
    });
  });

  test('summary keeps heart rates above 90 (the old row schema capped them)', () => {
    expect(summarizeVitals(openFixture(), { side: 'right' }).maxHeartRate).toBe(95);
  });

  test('summary is null, not 0, when no sample qualifies', () => {
    const db = openFixture();
    db.delete(vitals).run();
    expect(summarizeVitals(db, {})).toEqual({
      avgHeartRate: null,
      minHeartRate: null,
      maxHeartRate: null,
      avgHRV: null,
      avgBreathingRate: null,
    });
  });
});

describe('movement', () => {
  test('lists in time order', () => {
    expect(listMovement(openFixture(), { side: 'left' }).map((row) => row.totalMovement)).toEqual([
      140, 960,
    ]);
  });
});
