import type { SystemSample } from '@free-sleep/shared';
import { and, asc, desc, eq, gte, lt, lte } from 'drizzle-orm';
import type { Db } from '../connection.ts';
import { systemSamples } from '../schema.ts';

const columns = {
  at: systemSamples.at,
  reason: systemSamples.reason,
  bootId: systemSamples.bootId,
  uptimeSeconds: systemSamples.uptimeSeconds,
  memAvailableBytes: systemSamples.memAvailableBytes,
  serverRssBytes: systemSamples.serverRssBytes,
  load1m: systemSamples.load1m,
  diskFreeBytes: systemSamples.diskFreeBytes,
  frankenReconnects: systemSamples.frankenReconnects,
  statusReadFailures: systemSamples.statusReadFailures,
  flashWrittenBytes: systemSamples.flashWrittenBytes,
  flashLifeUsed: systemSamples.flashLifeUsed,
  flashPreEol: systemSamples.flashPreEol,
};

export function addSystemSample(db: Db, sample: SystemSample): void {
  db.insert(systemSamples).values(sample).run();
}

/** Retention: rows older than `before` (epoch seconds) are deleted. */
export function pruneSystemSamples(db: Db, before: number): void {
  db.delete(systemSamples).where(lt(systemSamples.at, before)).run();
}

/** Samples in [from, to], oldest first. */
export function systemSamplesBetween(db: Db, range: { from: number; to: number }): SystemSample[] {
  return db
    .select(columns)
    .from(systemSamples)
    .where(and(gte(systemSamples.at, range.from), lte(systemSamples.at, range.to)))
    .orderBy(asc(systemSamples.at), asc(systemSamples.id))
    .all();
}

/** The first and latest sample of the most recent boot, or undefined before the first sample. */
export function currentBootSamples(
  db: Db,
): { first: SystemSample; latest: SystemSample } | undefined {
  const latest = db.select(columns).from(systemSamples).orderBy(desc(systemSamples.id)).get();
  if (!latest) return undefined;
  const first = db
    .select(columns)
    .from(systemSamples)
    .where(eq(systemSamples.bootId, latest.bootId))
    .orderBy(asc(systemSamples.id))
    .get();
  if (!first) throw new Error('the latest sample has no boot');
  return { first, latest };
}
