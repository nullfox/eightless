// What decide() would have done on stored nights. Run against a COPY of a Pod's database
// (opening it applies migrations):
//   node server/src/autopilot/replay.ts <copy-of-free-sleep.db> <from YYYY-MM-DD> <to YYYY-MM-DD> [left|right] [conservative|standard]
// Uses today's schedules and settings for every night (history of edits is not stored) and
// simulates the bed following each change. Presence comes from presence_events, else from
// sleep_records' present intervals.
import path from 'node:path';
import {
  PROFILE_PARAMETERS,
  type AutopilotProfile,
  type AutopilotRules,
  type ChangeReason,
  type Side,
} from '@free-sleep/shared';
import { DateTime } from 'luxon';
import type { Db } from '../db/connection.ts';
import { listSleepRecords, listVitals } from '../db/repositories/metrics.ts';
import { presenceEventsAround, type PresenceEvent } from '../db/repositories/presenceEvents.ts';
import { getSchedules } from '../db/repositories/schedules.ts';
import { getSettings } from '../db/repositories/settings.ts';
import { nightEnd, scheduledTargetAt } from './baseline.ts';
import { decide, INITIAL_STATE } from './decide.ts';
import { presenceAt, sleepOnsetAt } from './presence.ts';

export type NightReplay = {
  night: string;
  /** False when nobody was in bed (or nothing was recorded): the night shows nothing about Autopilot. */
  inBed: boolean;
  evaluations: number;
  changes: { at: number; targetF: number; reason: ChangeReason }[];
  minOffsetF: number;
  maxOffsetF: number;
};

/** Presence transitions from sleep records, for databases without presence_events. */
function presenceFromSleepRecords(db: Db, side: Side, from: number, to: number): PresenceEvent[] {
  return listSleepRecords(db, { side, from, to })
    .flatMap((result) => (result.status === 'valid' ? result.record.presentIntervals : []))
    .flatMap(([start, end]) => [
      { side, timestamp: start, present: true },
      { side, timestamp: end, present: false },
    ])
    .sort((first, second) => first.timestamp - second.timestamp);
}

/** Each night from noon to noon in the Pod's zone, evaluated every 5 minutes. */
export function replayNights(
  db: Db,
  options: {
    side: Side;
    from: string;
    to: string;
    profile: AutopilotProfile;
    /** Default: the profile's own. */
    maxDeltaF?: number;
    /** Default: every rule on. */
    rules?: AutopilotRules;
  },
): NightReplay[] {
  const context = { settings: getSettings(db), schedules: getSchedules(db) };
  const zone = context.settings.timeZone;
  const parameters = {
    ...PROFILE_PARAMETERS[options.profile],
    ...(options.maxDeltaF === undefined ? {} : { maxDeltaF: options.maxDeltaF }),
  };
  const rules = options.rules ?? { phaseCurve: true, elevatedHeartRate: true, preWake: true };
  const nights: NightReplay[] = [];
  for (
    let day = DateTime.fromISO(options.from, { zone });
    day <= DateTime.fromISO(options.to, { zone });
    day = day.plus({ days: 1 })
  ) {
    const start = day.set({ hour: 12 }).toSeconds();
    const end = start + 86_400;
    const stored = presenceEventsAround(db, options.side, { from: start, to: end });
    const events =
      stored.length > 0 ? stored : presenceFromSleepRecords(db, options.side, start, end);
    const vitals = listVitals(db, { side: options.side, from: start - 12 * 3600, to: end });
    let state = INITIAL_STATE;
    let deviceTargetF: number | undefined;
    let lastBaseline: number | undefined;
    const replay: NightReplay = {
      night: day.toISODate() ?? '',
      inBed: events.some((event) => event.present),
      evaluations: 0,
      changes: [],
      minOffsetF: 0,
      maxOffsetF: 0,
    };
    for (let now = start; now < end; now += 300) {
      const baselineF = scheduledTargetAt(context, options.side, now);
      if (baselineF === undefined) continue;
      // The schedule's own changes reach the bed; Autopilot's offsets ride on top.
      if (baselineF !== lastBaseline) deviceTargetF = baselineF;
      lastBaseline = baselineF;
      const presence = presenceAt(events, now);
      const sleepOnset = sleepOnsetAt(events, now, parameters.absentResetMin * 60);
      const wake = nightEnd(context, options.side, now);
      const decision = decide({
        now,
        parameters,
        rules,
        suspension: undefined,
        baselineF,
        deviceTargetF: deviceTargetF ?? baselineF,
        present: presence.present,
        absentForSeconds:
          presence.present || presence.since === undefined ? 0 : now - presence.since,
        sleepOnset,
        plannedWake: wake.plannedWake,
        alarm: wake.alarm,
        heartRates: vitals.flatMap((row) =>
          row.timestamp <= now &&
          row.timestamp >= (sleepOnset ?? now - 12 * 3600) &&
          row.heartRate !== null &&
          row.heartRate > 0
            ? [{ timestamp: row.timestamp, heartRate: row.heartRate }]
            : [],
        ),
        state,
      });
      replay.evaluations++;
      state = decision.state;
      if (decision.kind === 'suspended') continue;
      // The offset it aims for after the maxDeltaF and hardware limits, not the unclamped sum.
      replay.minOffsetF = Math.min(replay.minOffsetF, decision.desiredF - baselineF);
      replay.maxOffsetF = Math.max(replay.maxOffsetF, decision.desiredF - baselineF);
      if (decision.kind === 'set-target') {
        deviceTargetF = decision.targetF;
        replay.changes.push({ at: now, targetF: decision.targetF, reason: decision.reason });
      }
    }
    nights.push(replay);
  }
  return nights;
}

if (import.meta.main) {
  const [file, from, to, side = 'left', profile = 'conservative'] = process.argv.slice(2);
  if (
    !file ||
    !from ||
    !to ||
    (side !== 'left' && side !== 'right') ||
    (profile !== 'conservative' && profile !== 'standard')
  ) {
    console.error(
      'usage: node server/src/autopilot/replay.ts <copy-of-free-sleep.db> <from YYYY-MM-DD> <to YYYY-MM-DD> [left|right] [conservative|standard]',
    );
    process.exit(2);
  }
  const { openDatabase } = await import('../db/connection.ts');
  const connection = openDatabase({
    file,
    migrationsFolder: path.resolve(import.meta.dirname, '../../drizzle'),
  });
  const zone = getSettings(connection.db).timeZone;
  for (const night of replayNights(connection.db, { side, from, to, profile })) {
    const changes = night.changes.map(
      (change) =>
        `${DateTime.fromSeconds(change.at, { zone }).toFormat('HH:mm')} ${String(change.targetF)}°F ${change.reason}`,
    );
    console.log(
      `${night.night}: ${String(night.evaluations)} evaluations, ${String(night.changes.length)} changes, offset ${String(night.minOffsetF)}..${String(night.maxOffsetF)} °F${changes.length > 0 ? `\n  ${changes.join('\n  ')}` : ''}`,
    );
  }
  connection.close();
}
