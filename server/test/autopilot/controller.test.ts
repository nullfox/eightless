import { DEFAULT_SIDE_AUTOPILOT_CONFIG, type AutopilotDecisionRow } from '@free-sleep/shared';
import { describe, expect, test } from 'vitest';
import { whoControls } from '../../src/autopilot/controller.ts';
import { INITIAL_STATE } from '../../src/autopilot/decide.ts';

const NOW = 1_800_000_000;
const config = { ...DEFAULT_SIDE_AUTOPILOT_CONFIG, mode: 'active' } as const;

const row = (change: Partial<AutopilotDecisionRow>): AutopilotDecisionRow => ({
  id: 1,
  side: 'left',
  decidedAt: NOW - 60,
  baselineF: 78,
  deviceTargetF: 78,
  deviceCurrentF: 78,
  phaseOffsetF: 0,
  reactiveOffsetF: 0,
  preWakeOffsetF: 0,
  offsetF: 0,
  newTargetF: null,
  kind: 'no-change',
  reason: 'at-target',
  applied: false,
  dryRun: false,
  error: null,
  ...change,
});

const base = { config, isOn: true, awayMode: false, now: NOW };

describe('whoControls', () => {
  test('an unread device is unknown, not off', () => {
    expect(whoControls({ ...base, isOn: undefined, latest: undefined })).toEqual({
      kind: 'unknown',
    });
  });

  test('away and off are nobody, even with Autopilot paused or acting', () => {
    const paused = { ...config, pausedUntil: NOW + 3600 };
    expect(whoControls({ ...base, config: paused, awayMode: true, latest: undefined })).toEqual({
      kind: 'idle',
      reason: 'away',
    });
    expect(whoControls({ ...base, config: paused, isOn: false, latest: undefined })).toEqual({
      kind: 'idle',
      reason: 'off',
    });
  });

  test('Autopilot off: the schedule', () => {
    expect(
      whoControls({ ...base, config: DEFAULT_SIDE_AUTOPILOT_CONFIG, latest: undefined }),
    ).toEqual({ kind: 'schedule', reason: 'watching' });
  });

  test('a pause beats an offset Autopilot had in place', () => {
    const latest = { row: row({ offsetF: -2, phaseOffsetF: -2 }), state: INITIAL_STATE };
    expect(whoControls({ ...base, config: { ...config, pausedUntil: NOW + 600 }, latest })).toEqual(
      { kind: 'you', reason: 'paused', until: NOW + 600 },
    );
  });

  test('a manual change is yours until the hold ends, then the schedule is back', () => {
    const latest = (until: number) => ({
      row: row({ kind: 'suspended', reason: 'manual-override' }),
      state: { ...INITIAL_STATE, manualSuspendUntil: until },
    });
    expect(whoControls({ ...base, latest: latest(NOW + 1800) })).toEqual({
      kind: 'you',
      reason: 'manual-change',
      until: NOW + 1800,
    });
    expect(whoControls({ ...base, latest: latest(NOW - 1) })).toEqual({
      kind: 'schedule',
      reason: 'watching',
    });
  });

  test('a standing offset is Autopilot, with each part of it', () => {
    const latest = {
      row: row({
        kind: 'set-target',
        applied: true,
        phaseOffsetF: -1,
        reactiveOffsetF: -1,
        offsetF: -2,
        reason: 'elevated-heart-rate',
      }),
      state: INITIAL_STATE,
    };
    expect(whoControls({ ...base, latest })).toEqual({
      kind: 'autopilot',
      phaseF: -1,
      reactiveF: -1,
      preWakeF: 0,
      offsetF: -2,
    });
  });

  test('no offset, or a decision too old to trust, is the schedule', () => {
    expect(whoControls({ ...base, latest: { row: row({}), state: INITIAL_STATE } })).toEqual({
      kind: 'schedule',
      reason: 'watching',
    });
    const stale = row({ offsetF: -2, phaseOffsetF: -2, decidedAt: NOW - 20 * 60 });
    expect(whoControls({ ...base, latest: { row: stale, state: INITIAL_STATE } })).toEqual({
      kind: 'schedule',
      reason: 'watching',
    });
  });

  test('an alarm or a schedule override hands the side back to the schedule', () => {
    const suspended = (reason: AutopilotDecisionRow['reason']) => ({
      row: row({ kind: 'suspended', reason }),
      state: INITIAL_STATE,
    });
    expect(whoControls({ ...base, latest: suspended('alarm-active') })).toEqual({
      kind: 'schedule',
      reason: 'alarm',
    });
    expect(whoControls({ ...base, latest: suspended('schedule-override') })).toEqual({
      kind: 'schedule',
      reason: 'schedule-override',
    });
  });
});
