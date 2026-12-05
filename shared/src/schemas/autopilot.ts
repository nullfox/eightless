// Autopilot Tier 1 configuration and decision shapes (see docs/autopilot-safety.md).
import { z } from 'zod';
import { SideSchema } from './schedules.ts';

export const AUTOPILOT_PROFILES = ['conservative', 'standard'] as const;
export type AutopilotProfile = (typeof AUTOPILOT_PROFILES)[number];

/** Tuning per profile (6.4). Starting points, not tuned on real data. Minutes are minutes. */
export type AutopilotParameters = {
  maxDeltaF: number;
  minChangeIntervalMin: number;
  stepF: number;
  phaseCoolF: number;
  phaseWarmF: number;
  phaseRampMin: number;
  hrElevatedZ: number;
  coolHoldMin: number;
  decayStepMin: number;
  preWakeLeadMin: number;
  preWakeMaxF: number;
  absentResetMin: number;
};

export const PROFILE_PARAMETERS: Record<AutopilotProfile, AutopilotParameters> = {
  conservative: {
    maxDeltaF: 2,
    minChangeIntervalMin: 20,
    stepF: 1,
    phaseCoolF: -1,
    phaseWarmF: 1,
    phaseRampMin: 30,
    hrElevatedZ: 1.5,
    coolHoldMin: 30,
    decayStepMin: 15,
    preWakeLeadMin: 45,
    preWakeMaxF: 2,
    absentResetMin: 15,
  },
  standard: {
    maxDeltaF: 3,
    minChangeIntervalMin: 15,
    stepF: 1,
    phaseCoolF: -2,
    phaseWarmF: 1,
    phaseRampMin: 30,
    hrElevatedZ: 1.0,
    coolHoldMin: 30,
    decayStepMin: 10,
    preWakeLeadMin: 45,
    preWakeMaxF: 3,
    absentResetMin: 15,
  },
};

/** Never more than this from the schedule, whatever the config says (6.4, 6.7.10). */
export const AUTOPILOT_HARD_MAX_DELTA_F = 5;

/**
 * off: does nothing. dry-run: decides every tick and logs what it would have done, sends nothing.
 * active: sends its changes to the Pod.
 */
export const AUTOPILOT_MODES = ['off', 'dry-run', 'active'] as const;
export type AutopilotMode = (typeof AUTOPILOT_MODES)[number];

/**
 * How long Autopilot stays out of the way after you change the temperature by hand. The last one
 * waits for the schedule's next change, and at least an hour.
 */
export const MANUAL_HOLDS = ['15m', '30m', '1h', '2h', 'until-schedule-change'] as const;
export type ManualHold = (typeof MANUAL_HOLDS)[number];
export const MANUAL_HOLD_SECONDS = {
  '15m': 15 * 60,
  '30m': 30 * 60,
  '1h': 60 * 60,
  '2h': 2 * 60 * 60,
} as const satisfies Partial<Record<ManualHold, number>>;

export const AutopilotRulesSchema = z.strictObject({
  phaseCurve: z.boolean(),
  elevatedHeartRate: z.boolean(),
  preWake: z.boolean(),
});

/** Per side. Out-of-range values are rejected, not clamped (6.6). */
export const SideAutopilotConfigSchema = z
  .strictObject({
    mode: z.enum(AUTOPILOT_MODES),
    profile: z.enum(AUTOPILOT_PROFILES),
    maxDeltaF: z.number().int().min(0).max(AUTOPILOT_HARD_MAX_DELTA_F),
    rules: AutopilotRulesSchema,
    manualHold: z.enum(MANUAL_HOLDS),
    /** "Pause tonight": no changes before this epoch second (0 = not paused). */
    pausedUntil: z.number().int().min(0),
  })
  .refine(
    (config) =>
      !config.rules.preWake || PROFILE_PARAMETERS[config.profile].preWakeMaxF <= config.maxDeltaF,
    {
      error:
        'Pre-wake warming for this profile needs a larger max change; raise it or turn pre-wake off',
      path: ['maxDeltaF'],
    },
  );

export const DEFAULT_SIDE_AUTOPILOT_CONFIG = {
  mode: 'off',
  profile: 'conservative',
  maxDeltaF: 2,
  rules: { phaseCurve: true, elevatedHeartRate: true, preWake: true },
  manualHold: 'until-schedule-change',
  pausedUntil: 0,
} as const satisfies z.input<typeof SideAutopilotConfigSchema>;

export const AutopilotConfigUpdateSchema = z.strictObject({
  side: SideSchema,
  config: SideAutopilotConfigSchema,
});

export const SUSPEND_REASONS = [
  'disabled',
  'powered-off',
  'away',
  'schedule-override',
  'alarm-active',
  'priming',
  'manual-override',
  'paused',
  'no-schedule',
  'clock-not-set',
] as const;
export const CHANGE_REASONS = [
  'phase-curve',
  'elevated-heart-rate',
  'decay',
  'pre-wake',
  'not-in-bed',
  'restore-baseline',
] as const;
export const NO_CHANGE_REASONS = ['at-target', 'rate-limited'] as const;

export const AutopilotDecisionRowSchema = z.object({
  id: z.number().int(),
  side: SideSchema,
  decidedAt: z.number().int(),
  baselineF: z.number().int().nullable(),
  deviceTargetF: z.number().int(),
  deviceCurrentF: z.number().int().nullable(),
  phaseOffsetF: z.number().int(),
  reactiveOffsetF: z.number().int(),
  preWakeOffsetF: z.number().int(),
  offsetF: z.number().int(),
  newTargetF: z.number().int().nullable(),
  kind: z.enum(['set-target', 'no-change', 'suspended']),
  reason: z.enum([...SUSPEND_REASONS, ...CHANGE_REASONS, ...NO_CHANGE_REASONS]),
  applied: z.boolean(),
  /** Decided as if active, but nothing was sent to the Pod. */
  dryRun: z.boolean(),
  error: z.string().nullable(),
});

/**
 * Who sets a side's temperature right now. Precedence: you (a pause, or a recent manual change)
 * over Autopilot over the schedule; a side that is off or away is nobody's.
 */
export const ControllerSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('unknown') }),
  z.strictObject({ kind: z.literal('idle'), reason: z.enum(['off', 'away']) }),
  z.strictObject({
    kind: z.literal('you'),
    reason: z.enum(['manual-change', 'paused']),
    /** Epoch seconds Autopilot waits until. */
    until: z.number().int(),
  }),
  z.strictObject({
    kind: z.literal('autopilot'),
    phaseF: z.number().int(),
    reactiveF: z.number().int(),
    preWakeF: z.number().int(),
    offsetF: z.number().int(),
  }),
  z.strictObject({
    kind: z.literal('schedule'),
    reason: z.enum(['watching', 'alarm', 'schedule-override', 'no-schedule', 'clock-not-set']),
  }),
]);

export type AutopilotRules = z.infer<typeof AutopilotRulesSchema>;
export type SideAutopilotConfig = z.infer<typeof SideAutopilotConfigSchema>;
export type SuspendReason = (typeof SUSPEND_REASONS)[number];
export type ChangeReason = (typeof CHANGE_REASONS)[number];
export type NoChangeReason = (typeof NO_CHANGE_REASONS)[number];
export type Controller = z.infer<typeof ControllerSchema>;
export type AutopilotDecisionRow = z.infer<typeof AutopilotDecisionRowSchema>;
