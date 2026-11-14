import type { HealthStatus } from '@free-sleep/shared';
import { and, asc, desc, eq, gte, lt, lte } from 'drizzle-orm';
import type { Db } from '../connection.ts';
import { healthChecks } from '../schema.ts';

export type HealthCheckRow = {
  at: number;
  component: string;
  status: HealthStatus;
  message: string;
};

const columns = {
  at: healthChecks.at,
  component: healthChecks.component,
  status: healthChecks.status,
  message: healthChecks.message,
};

export function addHealthChecks(db: Db, rows: readonly HealthCheckRow[]): void {
  if (rows.length > 0)
    db.insert(healthChecks)
      .values([...rows])
      .run();
}

/** Retention: rows older than `before` (epoch seconds) are deleted. */
export function pruneHealthChecks(db: Db, before: number): void {
  db.delete(healthChecks).where(lt(healthChecks.at, before)).run();
}

/**
 * Rows in [from, to], oldest first, preceded by each component's last row before `from`, so a
 * component that has not changed all day still has the row that says what it was.
 */
export function healthChecksAround(db: Db, range: { from: number; to: number }): HealthCheckRow[] {
  const components = db
    .selectDistinct({ component: healthChecks.component })
    .from(healthChecks)
    .where(lte(healthChecks.at, range.to))
    .all();
  const before = components.flatMap(({ component }) => {
    const row = db
      .select(columns)
      .from(healthChecks)
      .where(and(eq(healthChecks.component, component), lt(healthChecks.at, range.from)))
      .orderBy(desc(healthChecks.at), desc(healthChecks.id))
      .get();
    return row ? [row] : [];
  });
  const inside = db
    .select(columns)
    .from(healthChecks)
    .where(and(gte(healthChecks.at, range.from), lte(healthChecks.at, range.to)))
    .orderBy(asc(healthChecks.at), asc(healthChecks.id))
    .all();
  return [...before, ...inside];
}
