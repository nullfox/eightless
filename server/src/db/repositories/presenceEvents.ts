import type { Side } from '@free-sleep/shared';
import { and, asc, desc, eq, gte, lt, lte } from 'drizzle-orm';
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

/** Transitions for a side in [from, to], oldest first, plus the last one before `from` if any. */
export function presenceEventsAround(
  db: Db,
  side: Side,
  range: { from: number; to: number },
): PresenceEvent[] {
  const columns = {
    side: presenceEvents.side,
    timestamp: presenceEvents.timestamp,
    present: presenceEvents.present,
  };
  const before = db
    .select(columns)
    .from(presenceEvents)
    .where(and(eq(presenceEvents.side, side), lt(presenceEvents.timestamp, range.from)))
    .orderBy(desc(presenceEvents.timestamp), desc(presenceEvents.id))
    .get();
  const inside = db
    .select(columns)
    .from(presenceEvents)
    .where(
      and(
        eq(presenceEvents.side, side),
        gte(presenceEvents.timestamp, range.from),
        lte(presenceEvents.timestamp, range.to),
      ),
    )
    .orderBy(asc(presenceEvents.timestamp), asc(presenceEvents.id))
    .all();
  return before ? [before, ...inside] : inside;
}
