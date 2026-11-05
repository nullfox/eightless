import { eq } from 'drizzle-orm';
import type { Db } from '../connection.ts';
import { kvMeta } from '../schema.ts';

export type MetaKey = 'legacy_import_at';

export function getMeta(db: Db, key: MetaKey): string | undefined {
  return db.select().from(kvMeta).where(eq(kvMeta.key, key)).get()?.value;
}

export function setMeta(db: Db, key: MetaKey, value: string): void {
  db.insert(kvMeta)
    .values({ key, value })
    .onConflictDoUpdate({ target: kvMeta.key, set: { value } })
    .run();
}
