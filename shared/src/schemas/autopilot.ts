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

export const AutopilotRulesSchema = z.strictObject({
  phaseCurve: z.boolean(),
  elevatedHeartRate: z.boolean(),
  preWake: z.boolean(),
});

/** Per side. Out-of-range values are rejected, not clamped (6.6). */
export const SideAutopilotConfigSchema = z
  .strictObject({
    enabled: z.boolean(),
    profile: z.enum(AUTOPILOT_PROFILES),
    maxDeltaF: z.number().int().min(0).max(AUTOPILOT_HARD_MAX_DELTA_F),
    rules: AutopilotRulesSchema,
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
  enabled: false,
  profile: 'conservative',
  maxDeltaF: 2,
  rules: { phaseCurve: true, elevatedHeartRate: true, preWake: true },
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
  error: z.string().nullable(),
});

export type AutopilotRules = z.infer<typeof AutopilotRulesSchema>;
export type SideAutopilotConfig = z.infer<typeof SideAutopilotConfigSchema>;
export type SuspendReason = (typeof SUSPEND_REASONS)[number];
export type ChangeReason = (typeof CHANGE_REASONS)[number];
export type NoChangeReason = (typeof NO_CHANGE_REASONS)[number];
export type AutopilotDecisionRow = z.infer<typeof AutopilotDecisionRowSchema>;
