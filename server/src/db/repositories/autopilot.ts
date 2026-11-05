import {
  AutopilotDecisionRowSchema,
  DEFAULT_SIDE_AUTOPILOT_CONFIG,
  SideAutopilotConfigSchema,
  type AutopilotDecisionRow,
  type Side,
  type SideAutopilotConfig,
} from '@free-sleep/shared';
import { and, asc, desc, eq, gte, lt, lte } from 'drizzle-orm';
import { z } from 'zod';
import { INITIAL_STATE, type ControllerState } from '../../autopilot/decide.ts';
import type { Db } from '../connection.ts';
import { autopilotConfig, autopilotDecisions } from '../schema.ts';

const ParamsSchema = z.strictObject({
  maxDeltaF: z.number().int(),
  rules: z.strictObject({
    phaseCurve: z.boolean(),
    elevatedHeartRate: z.boolean(),
    preWake: z.boolean(),
  }),
  pausedUntil: z.number().int(),
});

const ControllerStateSchema = z.strictObject({
  reactiveOffsetF: z.number().int(),
  reactiveHoldUntil: z.number(),
  lastDecayAt: z.number(),
  lastTriggerBucketAt: z.number(),
  lastChangeAt: z.number(),
  lastAppliedTargetF: z.number().int().nullable(),
  manualSuspendUntil: z.number(),
}) satisfies z.ZodType<ControllerState>;

/** Off (the default) until a row is saved. */
export function getAutopilotConfig(db: Db, side: Side): SideAutopilotConfig {
  const row = db.select().from(autopilotConfig).where(eq(autopilotConfig.side, side)).get();
  if (!row) return SideAutopilotConfigSchema.parse(DEFAULT_SIDE_AUTOPILOT_CONFIG);
  const params = ParamsSchema.parse(JSON.parse(row.params));
  return SideAutopilotConfigSchema.parse({ enabled: row.enabled, profile: row.profile, ...params });
}

export function saveAutopilotConfig(db: Db, side: Side, config: SideAutopilotConfig): void {
  const row = {
    side,
    enabled: config.enabled,
    profile: config.profile,
    params: JSON.stringify({
      maxDeltaF: config.maxDeltaF,
      rules: config.rules,
      pausedUntil: config.pausedUntil,
    }),
  };
  db.insert(autopilotConfig)
    .values(row)
    .onConflictDoUpdate({ target: autopilotConfig.side, set: row })
    .run();
}

export type NewDecision = Omit<AutopilotDecisionRow, 'id'> & {
  inputs: unknown;
  state: ControllerState;
};

export function recordDecision(db: Db, decision: NewDecision): void {
  db.insert(autopilotDecisions)
    .values({
      ...decision,
      inputs: JSON.stringify(decision.inputs),
      state: JSON.stringify(decision.state),
    })
    .run();
}

/** The newest decision at or after `since`, with its controller state. */
export function latestDecision(
  db: Db,
  side: Side,
  since: number,
): { row: AutopilotDecisionRow; state: ControllerState } | undefined {
  const row = db
    .select()
    .from(autopilotDecisions)
    .where(and(eq(autopilotDecisions.side, side), gte(autopilotDecisions.decidedAt, since)))
    .orderBy(desc(autopilotDecisions.decidedAt), desc(autopilotDecisions.id))
    .get();
  if (!row) return undefined;
  return {
    row: AutopilotDecisionRowSchema.parse(row),
    state: ControllerStateSchema.parse(JSON.parse(row.state)),
  };
}

export function listDecisions(
  db: Db,
  side: Side,
  range: { from: number; to: number },
): AutopilotDecisionRow[] {
  return db
    .select()
    .from(autopilotDecisions)
    .where(
      and(
        eq(autopilotDecisions.side, side),
        gte(autopilotDecisions.decidedAt, range.from),
        lte(autopilotDecisions.decidedAt, range.to),
      ),
    )
    .orderBy(asc(autopilotDecisions.decidedAt), asc(autopilotDecisions.id))
    .all()
    .map((row) => AutopilotDecisionRowSchema.parse(row));
}

/** Retention: 180 days (HANDOFF.md section 12). */
export function pruneDecisions(db: Db, before: number): void {
  db.delete(autopilotDecisions).where(lt(autopilotDecisions.decidedAt, before)).run();
}

export { INITIAL_STATE };
