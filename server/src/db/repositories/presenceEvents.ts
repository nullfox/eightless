import type { Side } from '@free-sleep/shared';
import { desc, eq, lt } from 'drizzle-orm';
import type { Db } from '../connection.ts';
import { presenceEvents } from '../schema.ts';

export type PresenceEvent = { side: Side; timestamp: number; present: boolean };

export function addPresenceEvent(db: Db, event: PresenceEvent): void {
  db.insert(presenceEvents).values(event).run();
}

export function latestPresenceEvent(db: Db, side: Side): PresenceEvent | undefined {
  return db
    .select({
      side: presenceEvents.side,
      timestamp: presenceEvents.timestamp,
      present: presenceEvents.present,
    })
    .from(presenceEvents)
    .where(eq(presenceEvents.side, side))
    .orderBy(desc(presenceEvents.timestamp), desc(presenceEvents.id))
    .get();
}

/** Retention: rows older than `before` (epoch seconds) are deleted. */
export function prunePresenceEvents(db: Db, before: number): void {
  db.delete(presenceEvents).where(lt(presenceEvents.timestamp, before)).run();
}
