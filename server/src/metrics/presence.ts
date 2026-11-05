// Who is in bed, from the streamer's POST /api/metrics/presence. The latest value per side is kept
// in memory and a presence_events row is written only when it changes. Python posts only on
// change, so the latest value is loaded from the database at start instead of assuming "absent".
import type { Presence, Side } from '@free-sleep/shared';
import type { Db } from '../db/connection.ts';
import {
  addPresenceEvent,
  latestPresenceEvent,
  prunePresenceEvents,
} from '../db/repositories/presenceEvents.ts';

const RETENTION_SECONDS = 90 * 86_400;

export type PresenceTracker = ReturnType<typeof createPresenceTracker>;

export function createPresenceTracker(deps: { db: Db; now: () => number }) {
  prunePresenceEvents(deps.db, deps.now() - RETENTION_SECONDS);
  const initial = (side: Side) => {
    const latest = latestPresenceEvent(deps.db, side);
    return latest
      ? { present: latest.present, lastUpdatedAt: latest.timestamp }
      : { present: false, lastUpdatedAt: deps.now() };
  };
  const current: Presence = { left: initial('left'), right: initial('right') };

  return {
    get: (): Presence => structuredClone(current),
    /** Records a reading; every reading refreshes lastUpdatedAt, as before. */
    update(side: Side, present: boolean): void {
      const now = deps.now();
      if (current[side].present !== present)
        addPresenceEvent(deps.db, { side, timestamp: now, present });
      current[side] = { present, lastUpdatedAt: now };
    },
  };
}
