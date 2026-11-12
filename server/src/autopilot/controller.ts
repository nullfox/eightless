// Who is setting a side's temperature right now, for the Control page. Pure: the caller reads
// the config, the latest decision and the device. See ControllerSchema for the precedence.
import type { Controller, SideAutopilotConfig } from '@free-sleep/shared';
import type { AutopilotDecisionRow } from '@free-sleep/shared';
import type { ControllerState } from './decide.ts';

/** Autopilot evaluates every 5 minutes; an older decision means it is not running. */
const DECISION_FRESH_SECONDS = 16 * 60;

export function whoControls(input: {
  config: SideAutopilotConfig;
  latest: { row: AutopilotDecisionRow; state: ControllerState } | undefined;
  /** Undefined before the first status read. */
  isOn: boolean | undefined;
  awayMode: boolean;
  now: number;
}): Controller {
  const { config, latest, isOn, awayMode, now } = input;
  if (isOn === undefined) return { kind: 'unknown' };
  if (awayMode) return { kind: 'idle', reason: 'away' };
  if (!isOn) return { kind: 'idle', reason: 'off' };
  // A dry run changes nothing, so the schedule is what controls the bed.
  if (config.mode !== 'active') return { kind: 'schedule', reason: 'watching' };
  if (config.pausedUntil > now) return { kind: 'you', reason: 'paused', until: config.pausedUntil };
  if (!latest || now - latest.row.decidedAt > DECISION_FRESH_SECONDS)
    return { kind: 'schedule', reason: 'watching' };

  const { row, state } = latest;
  if (row.kind === 'suspended') {
    if (row.reason === 'manual-override' && state.manualSuspendUntil > now)
      return { kind: 'you', reason: 'manual-change', until: state.manualSuspendUntil };
    if (row.reason === 'alarm-active') return { kind: 'schedule', reason: 'alarm' };
    if (row.reason === 'schedule-override')
      return { kind: 'schedule', reason: 'schedule-override' };
    if (row.reason === 'no-schedule') return { kind: 'schedule', reason: 'no-schedule' };
    if (row.reason === 'clock-not-set') return { kind: 'schedule', reason: 'clock-not-set' };
    return { kind: 'schedule', reason: 'watching' };
  }
  if (row.offsetF === 0) return { kind: 'schedule', reason: 'watching' };
  return {
    kind: 'autopilot',
    phaseF: row.phaseOffsetF,
    reactiveF: row.reactiveOffsetF,
    preWakeF: row.preWakeOffsetF,
    offsetF: row.offsetF,
  };
}
