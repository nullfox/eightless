// Autopilot Tier 1 controller (rules and guards: docs/autopilot-safety.md). Pure: time and every reading are inputs.
//
// The target is the schedule baseline plus three independent offsets (night phase, reactive
// heart-rate cooling, pre-wake warming), summed, clamped to baseline ± maxDeltaF and 55-110 °F,
// and then approached at most stepF per change, no more often than minChangeIntervalMin.
import {
  TEMPERATURE_F,
  type AutopilotParameters,
  type AutopilotRules,
  type ChangeReason,
  type NoChangeReason,
  type SuspendReason,
} from '@free-sleep/shared';

/** Carried between evaluations (stored with each decision row). Epoch seconds; 0 = never. */
export type ControllerState = {
  /** <= 0: cooling added after elevated heart rate. */
  reactiveOffsetF: number;
  reactiveHoldUntil: number;
  lastDecayAt: number;
  /** The newest heart-rate bucket that already caused a cooling step. */
  lastTriggerBucketAt: number;
  lastChangeAt: number;
  /** What Autopilot last set (or accepted after a manual change); null before any. */
  lastAppliedTargetF: number | null;
  /** A manual change suspends Autopilot until this time. */
  manualSuspendUntil: number;
};

export const INITIAL_STATE: ControllerState = {
  reactiveOffsetF: 0,
  reactiveHoldUntil: 0,
  lastDecayAt: 0,
  lastTriggerBucketAt: 0,
  lastChangeAt: 0,
  lastAppliedTargetF: null,
  manualSuspendUntil: 0,
};

export type HeartRateBucket = { timestamp: number; heartRate: number };

export type DecideInput = {
  now: number;
  parameters: AutopilotParameters;
  rules: AutopilotRules;
  /** Set when Autopilot must not act (computed by the runner). */
  suspension: SuspendReason | undefined;
  baselineF: number;
  deviceTargetF: number;
  present: boolean;
  /** Seconds since the person left the bed; 0 while present. */
  absentForSeconds: number;
  /** Start of the current stay in bed (kept across short absences). */
  sleepOnset: number | undefined;
  /** Next enabled alarm, else the schedule's power-off. */
  plannedWake: number | undefined;
  alarm: { at: number; temperatureF: number } | undefined;
  /** Tonight's 5-minute heart-rate buckets. */
  heartRates: readonly HeartRateBucket[];
  state: ControllerState;
};

export type Offsets = { phaseF: number; reactiveF: number; preWakeF: number; totalF: number };

export type Decision =
  | { kind: 'suspended'; reason: SuspendReason; state: ControllerState }
  | {
      kind: 'no-change';
      reason: NoChangeReason;
      offsets: Offsets;
      desiredF: number;
      state: ControllerState;
    }
  | {
      kind: 'set-target';
      reason: ChangeReason;
      offsets: Offsets;
      desiredF: number;
      targetF: number;
      state: ControllerState;
    };

const MINUTE = 60;
const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

function median(values: readonly number[]): number {
  const sorted = [...values].sort((first, second) => first - second);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/**
 * R2: cooler in the first half of the night, warmer in the second, with a linear ramp of
 * phaseRampMin centred on the midpoint. Zero when the night is under 3 hours or already over.
 */
export function phaseOffsetF(input: DecideInput): number {
  const { parameters, sleepOnset, plannedWake, now } = input;
  if (
    !input.rules.phaseCurve ||
    !input.present ||
    sleepOnset === undefined ||
    plannedWake === undefined
  )
    return 0;
  const span = plannedWake - sleepOnset;
  if (span < 3 * 3600 || plannedWake <= now) return 0;
  const midpoint = sleepOnset + span / 2;
  const halfRamp = (parameters.phaseRampMin * MINUTE) / 2;
  if (now <= midpoint - halfRamp) return parameters.phaseCoolF;
  if (now >= midpoint + halfRamp) return parameters.phaseWarmF;
  const fraction = (now - (midpoint - halfRamp)) / (2 * halfRamp);
  return Math.round(
    parameters.phaseCoolF + (parameters.phaseWarmF - parameters.phaseCoolF) * fraction,
  );
}

/** R3 reads only recent, back-to-back readings: twice the 5-minute bucket it is designed around. */
const HEART_RATE_MAX_AGE = 10 * MINUTE;
const HEART_RATE_MAX_GAP = 10 * MINUTE;

/**
 * R3: the newest bucket's timestamp when the last two buckets both sit at least hrElevatedZ
 * robust z-scores (median and MAD of tonight) above tonight's median. Needs 6 buckets, the newest
 * at most HEART_RATE_MAX_AGE old and at most HEART_RATE_MAX_GAP after the one before it.
 */
export function elevatedHeartRateAt(
  buckets: readonly HeartRateBucket[],
  zThreshold: number,
  now: number,
): number | undefined {
  if (buckets.length < 6) return undefined;
  const ordered = [...buckets].sort((first, second) => first.timestamp - second.timestamp);
  const values = ordered.map((bucket) => bucket.heartRate);
  const center = median(values);
  const spread = 1.4826 * median(values.map((value) => Math.abs(value - center)));
  if (spread === 0) return undefined;
  const [previous, latest] = ordered.slice(-2);
  if (!previous || !latest) return undefined;
  if (now - latest.timestamp > HEART_RATE_MAX_AGE) return undefined;
  if (latest.timestamp - previous.timestamp > HEART_RATE_MAX_GAP) return undefined;
  const elevated = (bucket: HeartRateBucket) => (bucket.heartRate - center) / spread >= zThreshold;
  return elevated(previous) && elevated(latest) ? latest.timestamp : undefined;
}

/** R5: warming in the last preWakeLeadMin before an alarm, +stepF every 15 minutes, held 5 minutes before it. */
function preWakeOffsetF(input: DecideInput, phaseF: number): number | undefined {
  const { alarm, parameters, now } = input;
  if (!input.rules.preWake || !input.present || alarm === undefined) return undefined;
  const start = alarm.at - parameters.preWakeLeadMin * MINUTE;
  if (now < start || now >= alarm.at) return undefined;
  const steps = Math.floor((Math.min(now, alarm.at - 5 * MINUTE) - start) / (15 * MINUTE)) + 1;
  const byCount = steps * parameters.stepF;
  const byProfile = Math.max(0, parameters.preWakeMaxF - phaseF);
  const byAlarmTemperature = Math.max(0, alarm.temperatureF - input.baselineF - phaseF);
  return Math.min(byCount, byProfile, byAlarmTemperature);
}

export function decide(input: DecideInput): Decision {
  if (input.suspension !== undefined)
    return { kind: 'suspended', reason: input.suspension, state: input.state };
  const { parameters, now } = input;
  const state = { ...input.state };
  let reactiveReason: ChangeReason | undefined;

  const phaseF = phaseOffsetF(input);
  const preWake = preWakeOffsetF(input, phaseF);

  // R1: a long absence ends the cooling hold, so the reactive offset can decay.
  if (!input.present && input.absentForSeconds >= parameters.absentResetMin * MINUTE) {
    state.reactiveHoldUntil = Math.min(state.reactiveHoldUntil, now);
  }

  if (preWake !== undefined) {
    // R5 clears reactive cooling while it warms.
    state.reactiveOffsetF = 0;
  } else {
    const triggerAt =
      input.present && input.rules.elevatedHeartRate
        ? elevatedHeartRateAt(input.heartRates, parameters.hrElevatedZ, now)
        : undefined;
    if (triggerAt !== undefined && triggerAt > state.lastTriggerBucketAt) {
      // R3
      state.reactiveOffsetF = Math.max(
        state.reactiveOffsetF - parameters.stepF,
        -parameters.maxDeltaF,
      );
      state.reactiveHoldUntil = now + parameters.coolHoldMin * MINUTE;
      state.lastTriggerBucketAt = triggerAt;
      reactiveReason = 'elevated-heart-rate';
    } else if (
      state.reactiveOffsetF < 0 &&
      now >= state.reactiveHoldUntil &&
      now - state.lastDecayAt >= parameters.decayStepMin * MINUTE
    ) {
      // R4
      state.reactiveOffsetF = Math.min(state.reactiveOffsetF + parameters.stepF, 0);
      state.lastDecayAt = now;
      reactiveReason = 'decay';
    }
  }

  const offsets: Offsets = {
    phaseF,
    reactiveF: state.reactiveOffsetF,
    preWakeF: preWake ?? 0,
    totalF: phaseF + state.reactiveOffsetF + (preWake ?? 0),
  };
  // The clamp is a safety bound on the output; bad configuration is rejected before this.
  const low = Math.max(TEMPERATURE_F.min, input.baselineF - parameters.maxDeltaF);
  const high = Math.min(TEMPERATURE_F.max, input.baselineF + parameters.maxDeltaF);
  const desiredF = clamp(input.baselineF + offsets.totalF, low, high);

  const distance = desiredF - input.deviceTargetF;
  const targetF = clamp(
    input.deviceTargetF + Math.sign(distance) * Math.min(Math.abs(distance), parameters.stepF),
    low,
    high,
  );
  if (targetF === input.deviceTargetF)
    return { kind: 'no-change', reason: 'at-target', offsets, desiredF, state };
  if (now - state.lastChangeAt < parameters.minChangeIntervalMin * MINUTE) {
    return { kind: 'no-change', reason: 'rate-limited', offsets, desiredF, state };
  }

  const reason: ChangeReason =
    reactiveReason ??
    (preWake !== undefined ? 'pre-wake' : !input.present ? 'not-in-bed' : 'phase-curve');
  return {
    kind: 'set-target',
    reason,
    offsets,
    desiredF,
    targetF,
    state: { ...state, lastChangeAt: now, lastAppliedTargetF: targetF },
  };
}
