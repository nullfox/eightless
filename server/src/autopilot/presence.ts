import type { PresenceEvent } from '../db/repositories/presenceEvents.ts';

export type PresenceAt = { present: boolean; since: number | undefined };

/** The presence state at `at` from transitions sorted oldest first. */
export function presenceAt(events: readonly PresenceEvent[], at: number): PresenceAt {
  let state: PresenceAt = { present: false, since: undefined };
  for (const event of events) {
    if (event.timestamp > at) break;
    if (event.present !== state.present || state.since === undefined)
      state = { present: event.present, since: event.timestamp };
  }
  return state;
}

/**
 * Start of the current stay in bed at `at`: absences shorter than `resetSeconds` do not start a
 * new stay (R2). Undefined when the person is not in bed and has not been tonight.
 */
export function sleepOnsetAt(
  events: readonly PresenceEvent[],
  at: number,
  resetSeconds: number,
): number | undefined {
  let onset: number | undefined;
  let leftAt: number | undefined;
  for (const event of events) {
    if (event.timestamp > at) break;
    if (event.present) {
      if (onset === undefined || (leftAt !== undefined && event.timestamp - leftAt >= resetSeconds))
        onset = event.timestamp;
      leftAt = undefined;
    } else if (onset !== undefined && leftAt === undefined) {
      leftAt = event.timestamp;
    }
  }
  if (leftAt !== undefined && at - leftAt >= resetSeconds) return undefined;
  return onset;
}
