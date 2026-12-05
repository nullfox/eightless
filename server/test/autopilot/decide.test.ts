import {
  PROFILE_PARAMETERS,
  SideAutopilotConfigSchema,
  DEFAULT_SIDE_AUTOPILOT_CONFIG,
} from '@free-sleep/shared';
import { describe, expect, test } from 'vitest';
import {
  decide,
  elevatedHeartRateAt,
  INITIAL_STATE,
  phaseOffsetF,
  type DecideInput,
} from '../../src/autopilot/decide.ts';

const HOUR = 3600;
const MINUTE = 60;
const ONSET = 1_800_000_000; // 23:00 in this story
const WAKE = ONSET + 8 * HOUR;
const standard = PROFILE_PARAMETERS.standard;
const steadyHeartRates = Array.from({ length: 10 }, (_, index) => ({
  timestamp: ONSET + index * 5 * MINUTE,
  heartRate: 58 + (index % 3),
}));

function input(overrides: Partial<DecideInput> = {}): DecideInput {
  return {
    now: ONSET + 30 * MINUTE,
    parameters: standard,
    rules: { phaseCurve: true, elevatedHeartRate: true, preWake: true },
    suspension: undefined,
    baselineF: 78,
    deviceTargetF: 78,
    present: true,
    absentForSeconds: 0,
    sleepOnset: ONSET,
    plannedWake: WAKE,
    alarm: undefined,
    heartRates: steadyHeartRates,
    state: INITIAL_STATE,
    ...overrides,
  };
}

describe('rules (6.5)', () => {
  test('suspend: nothing is computed and state passes through', () => {
    const state = { ...INITIAL_STATE, reactiveOffsetF: -1 };
    expect(decide(input({ suspension: 'away', state }))).toEqual({
      kind: 'suspended',
      reason: 'away',
      state,
    });
  });

  test('R2 early night: cooler, approached one step at a time', () => {
    expect(decide(input())).toMatchObject({
      kind: 'set-target',
      reason: 'phase-curve',
      desiredF: 76,
      targetF: 77,
      offsets: { phaseF: -2 },
    });
  });

  test('R2 late night: warmer', () => {
    expect(decide(input({ now: WAKE - HOUR }))).toMatchObject({
      kind: 'set-target',
      desiredF: 79,
      targetF: 79,
      offsets: { phaseF: 1 },
    });
  });

  test('R2 is off for a night under 3 hours or one already over', () => {
    expect(phaseOffsetF(input({ plannedWake: ONSET + 2 * HOUR }))).toBe(0);
    expect(phaseOffsetF(input({ now: WAKE + MINUTE }))).toBe(0);
  });

  test('R1 not in bed: no phase offset; the target goes back toward the schedule', () => {
    expect(
      decide(input({ present: false, absentForSeconds: 120, deviceTargetF: 76 })),
    ).toMatchObject({
      kind: 'set-target',
      reason: 'not-in-bed',
      desiredF: 78,
      targetF: 77,
      offsets: { phaseF: 0 },
    });
  });

  test('R3 two elevated buckets add one cooling step, once per new trigger', () => {
    const heartRates = [
      ...steadyHeartRates,
      { timestamp: ONSET + 50 * MINUTE, heartRate: 75 },
      { timestamp: ONSET + 55 * MINUTE, heartRate: 76 },
    ];
    const first = decide(input({ now: ONSET + 56 * MINUTE, heartRates }));
    expect(first).toMatchObject({
      kind: 'set-target',
      reason: 'elevated-heart-rate',
      offsets: { reactiveF: -1, totalF: -3 },
    });
    expect(first.state.reactiveHoldUntil).toBe(ONSET + 56 * MINUTE + 30 * MINUTE);
    const again = decide(
      input({ now: ONSET + 61 * MINUTE, heartRates, state: first.state, deviceTargetF: 77 }),
    );
    expect(again.state.reactiveOffsetF).toBe(-1);
  });

  test('R3 needs six buckets and a real spread', () => {
    const now = ONSET + 46 * MINUTE;
    expect(elevatedHeartRateAt(steadyHeartRates.slice(0, 5), 1, now)).toBeUndefined();
    expect(
      elevatedHeartRateAt(
        steadyHeartRates.map((bucket) => ({ ...bucket, heartRate: 60 })),
        1,
        now,
      ),
    ).toBeUndefined();
  });

  test('R3 reads only a recent pair of readings at most 10 minutes apart', () => {
    const withPair = (first: number, second: number) => [
      ...steadyHeartRates,
      { timestamp: ONSET + first * MINUTE, heartRate: 75 },
      { timestamp: ONSET + second * MINUTE, heartRate: 76 },
    ];
    const z = standard.hrElevatedZ;
    expect(elevatedHeartRateAt(withPair(50, 60), z, ONSET + 70 * MINUTE)).toBe(ONSET + 60 * MINUTE);
    // The newest reading is over 10 minutes old (vitals stopped arriving).
    expect(elevatedHeartRateAt(withPair(50, 60), z, ONSET + 71 * MINUTE)).toBeUndefined();
    // Two readings with a gap between them are not two in a row.
    expect(elevatedHeartRateAt(withPair(50, 61), z, ONSET + 62 * MINUTE)).toBeUndefined();
    const stale = decide(input({ now: ONSET + 71 * MINUTE, heartRates: withPair(50, 60) }));
    expect(stale.state.reactiveOffsetF).toBe(0);
  });

  test('R4 after the hold, the reactive offset decays one step per decayStepMin', () => {
    const state = {
      ...INITIAL_STATE,
      reactiveOffsetF: -2,
      reactiveHoldUntil: ONSET,
      lastDecayAt: 0,
    };
    const decayed = decide(input({ now: WAKE - HOUR, state, deviceTargetF: 77 }));
    expect(decayed.state.reactiveOffsetF).toBe(-1);
    expect(decayed).toMatchObject({ reason: 'decay' });
    const tooSoon = decide(
      input({ now: WAKE - HOUR + 5 * MINUTE, state: decayed.state, deviceTargetF: 78 }),
    );
    expect(tooSoon.state.reactiveOffsetF).toBe(-1);
  });

  test('R5 pre-wake: +1 every 15 minutes from 45 minutes out, held 5 minutes before, reactive cleared', () => {
    const alarm = { at: WAKE, temperatureF: 90 };
    const state = { ...INITIAL_STATE, reactiveOffsetF: -1, reactiveHoldUntil: WAKE };
    const offsetsAt = (minutesBefore: number) => {
      const decision = decide(input({ now: WAKE - minutesBefore * MINUTE, alarm, state }));
      return decision.kind === 'suspended'
        ? undefined
        : [decision.offsets.preWakeF, decision.offsets.reactiveF];
    };
    expect(offsetsAt(50)).toEqual([0, -1]);
    expect(offsetsAt(44)).toEqual([1, 0]);
    expect(offsetsAt(29)).toEqual([2, 0]);
    // standard preWakeMaxF 3 counts the +1 phase offset already applied, so pre-wake tops out at 2.
    expect(offsetsAt(6)).toEqual([2, 0]);
    expect(offsetsAt(1)).toEqual([2, 0]);
  });

  test('R5 never warms above the alarm temperature', () => {
    const decision = decide(
      input({ now: WAKE - 10 * MINUTE, alarm: { at: WAKE, temperatureF: 79 } }),
    );
    expect(decision.kind !== 'suspended' && decision.offsets.preWakeF).toBe(0);
  });

  test('rate limit: no change within minChangeIntervalMin of the last one', () => {
    const state = { ...INITIAL_STATE, lastChangeAt: ONSET + 25 * MINUTE };
    expect(decide(input({ state }))).toMatchObject({
      kind: 'no-change',
      reason: 'rate-limited',
      desiredF: 76,
    });
  });

  test('already at the desired target', () => {
    expect(decide(input({ deviceTargetF: 76 }))).toMatchObject({
      kind: 'no-change',
      reason: 'at-target',
    });
  });
});

describe('safety (docs/autopilot-safety.md)', () => {
  test('1. the target never leaves baseline ± maxDeltaF or 55-110 °F', () => {
    for (let baselineF = 55; baselineF <= 110; baselineF++) {
      for (const deviceTargetF of [55, baselineF - 4, baselineF, baselineF + 4, 110]) {
        for (const state of [INITIAL_STATE, { ...INITIAL_STATE, reactiveOffsetF: -5 }]) {
          const decision = decide(
            input({
              baselineF,
              deviceTargetF: Math.min(110, Math.max(55, deviceTargetF)),
              state,
              alarm: { at: WAKE, temperatureF: 110 },
              now: WAKE - 10 * MINUTE,
            }),
          );
          if (decision.kind !== 'set-target') continue;
          expect(Math.abs(decision.targetF - baselineF)).toBeLessThanOrEqual(standard.maxDeltaF);
          expect(decision.targetF).toBeGreaterThanOrEqual(55);
          expect(decision.targetF).toBeLessThanOrEqual(110);
        }
      }
    }
  });

  test('2. at most one change per minChangeIntervalMin, ticking every 5 minutes', () => {
    let state = INITIAL_STATE;
    let deviceTargetF = 78;
    const changes: number[] = [];
    for (let now = ONSET; now < ONSET + 2 * HOUR; now += 5 * MINUTE) {
      const decision = decide(
        input({ now, state, deviceTargetF, parameters: { ...standard, phaseCoolF: -3 } }),
      );
      state = decision.state;
      if (decision.kind === 'set-target') {
        changes.push(now);
        deviceTargetF = decision.targetF;
      }
    }
    expect(changes.length).toBeGreaterThan(1);
    for (let index = 1; index < changes.length; index++) {
      expect((changes[index] ?? 0) - (changes[index - 1] ?? 0)).toBeGreaterThanOrEqual(
        standard.minChangeIntervalMin * MINUTE,
      );
    }
  });

  test('3. absent with no offset to undo: no change', () => {
    expect(decide(input({ present: false, absentForSeconds: 3600 }))).toMatchObject({
      kind: 'no-change',
      reason: 'at-target',
    });
  });

  test('7. at and after the alarm time pre-wake does nothing (the alarm owns that moment)', () => {
    const decision = decide(
      input({ now: WAKE, alarm: { at: WAKE, temperatureF: 90 }, plannedWake: WAKE + 60 }),
    );
    expect(decision.kind !== 'suspended' && decision.offsets.preWakeF).toBe(0);
  });

  test('9. the phase offset moves at most one step between consecutive minutes across the night', () => {
    let previous = phaseOffsetF(input({ now: ONSET }));
    for (let now = ONSET; now <= WAKE; now += MINUTE) {
      const offset = phaseOffsetF(input({ now }));
      expect(Math.abs(offset - previous)).toBeLessThanOrEqual(standard.stepF);
      previous = offset;
    }
    expect(previous).toBe(0); // at wake time the night is over
  });

  test('10. maxDeltaF above 5, or pre-wake needing more than maxDeltaF, is rejected', () => {
    expect(
      SideAutopilotConfigSchema.safeParse({ ...DEFAULT_SIDE_AUTOPILOT_CONFIG, maxDeltaF: 9 })
        .success,
    ).toBe(false);
    expect(
      SideAutopilotConfigSchema.safeParse({
        ...DEFAULT_SIDE_AUTOPILOT_CONFIG,
        profile: 'standard',
        maxDeltaF: 2,
      }).success,
    ).toBe(false);
    expect(
      SideAutopilotConfigSchema.safeParse({
        ...DEFAULT_SIDE_AUTOPILOT_CONFIG,
        profile: 'standard',
        maxDeltaF: 2,
        rules: { ...DEFAULT_SIDE_AUTOPILOT_CONFIG.rules, preWake: false },
      }).success,
    ).toBe(true);
    expect(SideAutopilotConfigSchema.safeParse(DEFAULT_SIDE_AUTOPILOT_CONFIG).success).toBe(true);
  });
});
