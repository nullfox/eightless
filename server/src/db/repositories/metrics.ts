// Read side of the tables Python writes (sleep_records, vitals, movement).
import {
  IntervalsSchema,
  MovementRecordSchema,
  SideSchema,
  VitalsRecordSchema,
  type MetricsRange,
  type MovementRecord,
  type SleepRecordResult,
  type VitalsRecord,
  type VitalsSummary,
} from '@free-sleep/shared';
import { and, asc, avg, between, eq, gte, lte, max, min, ne, type SQL } from 'drizzle-orm';
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core';
import type { Db } from '../connection.ts';
import { movement, sleepRecords, vitals } from '../schema.ts';

function inRange(
  range: MetricsRange,
  columns: { side: SQLiteColumn; from: SQLiteColumn; to: SQLiteColumn },
) {
  const conditions: SQL[] = [];
  if (range.side !== undefined) conditions.push(eq(columns.side, range.side));
  if (range.from !== undefined) conditions.push(gte(columns.from, range.from));
  if (range.to !== undefined) conditions.push(lte(columns.to, range.to));
  return and(...conditions);
}

/** Parses one JSON intervals column; the error message names the column. */
function parseIntervals(column: string, json: string) {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return { success: false as const, reason: `${column} is not JSON` };
  }
  const result = IntervalsSchema.safeParse(value);
  if (!result.success)
    return {
      success: false as const,
      reason: `${column}: ${result.error.issues[0]?.message ?? 'invalid'}`,
    };
  return { success: true as const, data: result.data };
}

/** Sleep periods overlapping [from, to], oldest first. Rows that fail validation are reported as invalid. */
export function listSleepRecords(db: Db, range: MetricsRange): SleepRecordResult[] {
  const rows = db
    .select()
    .from(sleepRecords)
    .where(
      inRange(range, {
        side: sleepRecords.side,
        from: sleepRecords.leftBedAt,
        to: sleepRecords.enteredBedAt,
      }),
    )
    .orderBy(asc(sleepRecords.enteredBedAt))
    .all();

  return rows.map((row): SleepRecordResult => {
    const side = SideSchema.safeParse(row.side);
    if (!side.success)
      return { status: 'invalid', id: row.id, reason: `side: ${JSON.stringify(row.side)}` };
    const present = parseIntervals('present_intervals', row.presentIntervals);
    if (!present.success) return { status: 'invalid', id: row.id, reason: present.reason };
    const notPresent = parseIntervals('not_present_intervals', row.notPresentIntervals);
    if (!notPresent.success) return { status: 'invalid', id: row.id, reason: notPresent.reason };
    return {
      status: 'valid',
      record: {
        id: row.id,
        side: side.data,
        enteredBedAt: row.enteredBedAt,
        leftBedAt: row.leftBedAt,
        sleepPeriodSeconds: row.sleepPeriodSeconds,
        timesExitedBed: row.timesExitedBed,
        presentIntervals: present.data,
        notPresentIntervals: notPresent.data,
      },
    };
  });
}

/** Idempotent: deleting a missing id is not an error. */
export function deleteSleepRecord(db: Db, id: number): void {
  db.delete(sleepRecords).where(eq(sleepRecords.id, id)).run();
}

/** Epoch seconds of the newest vitals row of either side; null when there are none. */
export function latestVitalsAt(db: Db): number | null {
  return (
    db
      .select({ latest: max(vitals.timestamp) })
      .from(vitals)
      .get()?.latest ?? null
  );
}

export function listVitals(db: Db, range: MetricsRange): VitalsRecord[] {
  const rows = db
    .select()
    .from(vitals)
    .where(inRange(range, { side: vitals.side, from: vitals.timestamp, to: vitals.timestamp }))
    .orderBy(asc(vitals.timestamp))
    .all();
  return VitalsRecordSchema.array().parse(rows);
}

const roundOrNull = (value: string | number | null) =>
  value === null ? null : Math.round(Number(value));

/**
 * Heart rate over every bucket; HRV and breathing rate skip the 0 Python writes when it could
 * not compute them and keep the old server's plausibility bands (HRV 30-120, breathing 5-20).
 */
export function summarizeVitals(db: Db, range: MetricsRange): VitalsSummary {
  const where = inRange(range, { side: vitals.side, from: vitals.timestamp, to: vitals.timestamp });
  const heart = db
    .select({
      average: avg(vitals.heartRate),
      lowest: min(vitals.heartRate),
      highest: max(vitals.heartRate),
    })
    .from(vitals)
    .where(where)
    .get();
  const hrv = db
    .select({ average: avg(vitals.hrv) })
    .from(vitals)
    .where(and(where, ne(vitals.hrv, 0), between(vitals.hrv, 30, 120)))
    .get();
  const breathing = db
    .select({ average: avg(vitals.breathingRate) })
    .from(vitals)
    .where(and(where, ne(vitals.breathingRate, 0), between(vitals.breathingRate, 5, 20)))
    .get();
  return {
    avgHeartRate: roundOrNull(heart?.average ?? null),
    minHeartRate: roundOrNull(heart?.lowest ?? null),
    maxHeartRate: roundOrNull(heart?.highest ?? null),
    avgHRV: roundOrNull(hrv?.average ?? null),
    avgBreathingRate: roundOrNull(breathing?.average ?? null),
  };
}

export function listMovement(db: Db, range: MetricsRange): MovementRecord[] {
  const rows = db
    .select()
    .from(movement)
    .where(
      inRange(range, { side: movement.side, from: movement.timestamp, to: movement.timestamp }),
    )
    .orderBy(asc(movement.timestamp))
    .all();
  return MovementRecordSchema.array().parse(rows);
}

/**
 * Moves a sleep record's window (the old PUT /api/metrics/sleep/:id): the period is recomputed,
 * and times exited is the number of absences that fall wholly inside the new window.
 */
export function updateSleepWindow(
  db: Db,
  update: { id: number; enteredBedAt: number; leftBedAt: number },
): SleepRecordResult | undefined {
  const row = db.select().from(sleepRecords).where(eq(sleepRecords.id, update.id)).get();
  if (!row) return undefined;
  const absences = parseIntervals('not_present_intervals', row.notPresentIntervals);
  if (!absences.success) throw new Error(`Sleep record ${String(update.id)}: ${absences.reason}`);
  const timesExitedBed = absences.data.filter(
    ([start, end]) => start >= update.enteredBedAt && end <= update.leftBedAt,
  ).length;
  db.update(sleepRecords)
    .set({
      enteredBedAt: update.enteredBedAt,
      leftBedAt: update.leftBedAt,
      sleepPeriodSeconds: update.leftBedAt - update.enteredBedAt,
      timesExitedBed,
    })
    .where(eq(sleepRecords.id, update.id))
    .run();
  return listSleepRecords(db, {}).find(
    (result) => (result.status === 'valid' ? result.record.id : result.id) === update.id,
  );
}
