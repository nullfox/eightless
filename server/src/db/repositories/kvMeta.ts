import { eq } from 'drizzle-orm';
import type { Db } from '../connection.ts';
import { kvMeta } from '../schema.ts';

/** scheduler_not_before: the scheduler never runs events at or before this epoch second (set on
 * first start and on every settings or schedules save, P4-4). */
export type MetaKey = 'legacy_import_at' | 'scheduler_not_before';

export function getMeta(db: Db, key: MetaKey): string | undefined {
  return db.select().from(kvMeta).where(eq(kvMeta.key, key)).get()?.value;
}

export function setMeta(db: Db, key: MetaKey, value: string): void {
  db.insert(kvMeta)
    .values({ key, value })
    .onConflictDoUpdate({ target: kvMeta.key, set: { value } })
    .run();
}
