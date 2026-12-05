// Last night as structured data and a few plain sentences from fixed templates. It reports
// what was measured and what Autopilot did; it never names a sleep stage or makes a health claim.
import type {
  AutopilotDecisionRow,
  Schedules,
  Settings,
  Side,
  SideAutopilotConfig,
  TemperatureFormat,
} from '@free-sleep/shared';
import { DateTime } from 'luxon';
import type { Db } from '../db/connection.ts';
import { getAutopilotConfig, listDecisions } from '../db/repositories/autopilot.ts';
import { listSleepRecords, listVitals } from '../db/repositories/metrics.ts';
import { planEvents } from '../scheduling/planner.ts';

const WINDOW_SECONDS = 16 * 3600;

export type NightSummary = {
  side: Side;
  window: { from: number; to: number };
  sleep:
    | { enteredBedAt: number; leftBedAt: number; timeInBedSeconds: number; timesExitedBed: number }
    | undefined;
  heartRate: { average: number | null; samples: number };
  hrv: { average: number | null; samples: number };
  schedule: {
    at: number;
    kind: 'power-on' | 'set-temperature' | 'power-off';
    temperatureF: number | null;
  }[];
  autopilot: {
    mode: SideAutopilotConfig['mode'];
    changes: { at: number; fromF: number; toF: number; reason: AutopilotDecisionRow['reason'] }[];
    /** Dry run only: what it would have set. */
    wouldHaveChanged: { at: number; toF: number; reason: AutopilotDecisionRow['reason'] }[];
    suspensions: { reason: AutopilotDecisionRow['reason']; firstAt: number; count: number }[];
    failures: number;
  };
};

const average = (values: readonly number[]) =>
  values.length === 0
    ? null
    : Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);

export function nightSummary(
  deps: { db: Db; now: number; context: { settings: Settings; schedules: Schedules } },
  side: Side,
): NightSummary {
  const window = { from: deps.now - WINDOW_SECONDS, to: deps.now };
  const record = listSleepRecords(deps.db, { side, from: window.from, to: window.to })
    .flatMap((result) =>
      result.status === 'valid' && result.record.leftBedAt <= window.to ? [result.record] : [],
    )
    .at(-1);
  const vitalsRange = record
    ? { side, from: record.enteredBedAt, to: record.leftBedAt }
    : { side, ...window };
  const vitals = listVitals(deps.db, vitalsRange);
  const heartRates = vitals.flatMap((row) =>
    row.heartRate !== null && row.heartRate > 0 ? [row.heartRate] : [],
  );
  const hrvs = vitals.flatMap((row) => (row.hrv !== null && row.hrv > 0 ? [row.hrv] : []));

  const schedule = planEvents({ ...deps.context, biometricsEnabled: false, ...window }).flatMap(
    (event) =>
      'side' in event &&
      event.side === side &&
      (event.kind === 'power-on' || event.kind === 'set-temperature' || event.kind === 'power-off')
        ? [
            {
              at: event.at,
              kind: event.kind,
              temperatureF: event.kind === 'power-off' ? null : event.temperatureF,
            },
          ]
        : [],
  );

  const decisions = listDecisions(deps.db, side, window);
  const suspensions = new Map<AutopilotDecisionRow['reason'], { firstAt: number; count: number }>();
  for (const row of decisions.filter((entry) => entry.kind === 'suspended')) {
    const existing = suspensions.get(row.reason);
    suspensions.set(
      row.reason,
      existing ? { ...existing, count: existing.count + 1 } : { firstAt: row.decidedAt, count: 1 },
    );
  }

  return {
    side,
    window,
    sleep: record && {
      enteredBedAt: record.enteredBedAt,
      leftBedAt: record.leftBedAt,
      timeInBedSeconds: record.leftBedAt - record.enteredBedAt,
      timesExitedBed: record.timesExitedBed,
    },
    heartRate: { average: average(heartRates), samples: heartRates.length },
    hrv: { average: average(hrvs), samples: hrvs.length },
    schedule,
    autopilot: {
      mode: getAutopilotConfig(deps.db, side).mode,
      changes: decisions.flatMap((row) =>
        row.kind === 'set-target' && row.applied && row.newTargetF !== null
          ? [
              {
                at: row.decidedAt,
                fromF: row.deviceTargetF,
                toF: row.newTargetF,
                reason: row.reason,
              },
            ]
          : [],
      ),
      wouldHaveChanged: decisions.flatMap((row) =>
        row.dryRun && row.kind === 'set-target' && row.newTargetF !== null
          ? [{ at: row.decidedAt, toF: row.newTargetF, reason: row.reason }]
          : [],
      ),
      suspensions: [...suspensions].map(([reason, entry]) => ({ reason, ...entry })),
      failures: decisions.filter((row) => row.error !== null).length,
    },
  };
}

const REASON_TEXT: Record<AutopilotDecisionRow['reason'], string> = {
  'phase-curve': 'night-phase curve',
  'elevated-heart-rate': 'heart rate above your usual for the night',
  decay: 'easing back after cooling',
  'pre-wake': 'warming before the alarm',
  'not-in-bed': 'out of bed',
  'restore-baseline': 'back to the schedule after Autopilot was turned off',
  'at-target': 'no change needed',
  'rate-limited': 'waiting between changes',
  disabled: 'turned off',
  'powered-off': 'the side was off',
  away: 'away mode',
  'schedule-override': 'temperature schedule paused',
  'alarm-active': 'the alarm was running',
  priming: 'the Pod was priming',
  'manual-override': 'a manual change',
  paused: 'paused for the night',
  'no-schedule': 'no schedule running',
  'clock-not-set': 'the clock was not set',
};

/** Plain sentences from fixed templates over a NightSummary. */
export function morningBrief(
  summary: NightSummary,
  display: { timeZone: string; temperatureFormat: TemperatureFormat },
): string[] {
  const time = (seconds: number) =>
    DateTime.fromSeconds(seconds, { zone: display.timeZone }).toFormat('HH:mm');
  const temperature = (temperatureF: number) =>
    display.temperatureFormat === 'fahrenheit'
      ? `${String(temperatureF)}°F`
      : `${String(Math.round(((temperatureF - 32) * 5) / 9))}°C`;
  const lines: string[] = [];

  if (summary.sleep) {
    const hours = Math.floor(summary.sleep.timeInBedSeconds / 3600);
    const minutes = Math.round((summary.sleep.timeInBedSeconds % 3600) / 60);
    const exits = summary.sleep.timesExitedBed;
    lines.push(
      `In bed ${time(summary.sleep.enteredBedAt)}-${time(summary.sleep.leftBedAt)} (${String(hours)}h ${String(minutes)}m), out of bed ${String(exits)} ${exits === 1 ? 'time' : 'times'}.`,
    );
  } else {
    lines.push('No sleep record for last night.');
  }

  const vitalsParts: string[] = [];
  if (summary.heartRate.average !== null) {
    vitalsParts.push(
      `heart rate averaged ${String(summary.heartRate.average)} bpm over ${String(summary.heartRate.samples)} readings`,
    );
  }
  if (summary.hrv.average !== null)
    vitalsParts.push(
      `HRV averaged ${String(summary.hrv.average)} ms over ${String(summary.hrv.samples)} readings`,
    );
  lines.push(
    vitalsParts.length > 0
      ? `${vitalsParts.join('; ').replace(/^./, (letter) => letter.toUpperCase())}.`
      : 'No heart-rate readings.',
  );

  const firstOn = summary.schedule.find((event) => event.kind === 'power-on');
  if (firstOn?.temperatureF != null) {
    const steps = summary.schedule
      .filter((event) => event.kind === 'set-temperature')
      .map((event) => `${temperature(event.temperatureF ?? 0)} at ${time(event.at)}`);
    lines.push(
      `Schedule: on at ${time(firstOn.at)} at ${temperature(firstOn.temperatureF)}${steps.length > 0 ? `, then ${steps.join(', ')}` : ''}.`,
    );
  }

  const { autopilot } = summary;
  if (autopilot.wouldHaveChanged.length > 0) {
    const changes = autopilot.wouldHaveChanged.map(
      (change) =>
        `${time(change.at)} to ${temperature(change.toF)} (${REASON_TEXT[change.reason]})`,
    );
    lines.push(
      `Autopilot dry run: it would have made ${String(changes.length)} ${changes.length === 1 ? 'change' : 'changes'}: ${changes.join('; ')}. Nothing was sent to the Pod.`,
    );
  } else if (autopilot.mode === 'dry-run') {
    lines.push('Autopilot dry run: it would have made no changes. Nothing was sent to the Pod.');
  } else if (autopilot.mode === 'off' && autopilot.changes.length === 0) {
    lines.push('Autopilot was off.');
  } else if (autopilot.changes.length === 0) {
    lines.push('Autopilot made no changes.');
  } else {
    const changes = autopilot.changes.map(
      (change) =>
        `${time(change.at)} to ${temperature(change.toF)} (${REASON_TEXT[change.reason]})`,
    );
    lines.push(
      `Autopilot made ${String(changes.length)} ${changes.length === 1 ? 'change' : 'changes'}: ${changes.join('; ')}.`,
    );
  }
  const notable = autopilot.suspensions.filter((entry) => entry.reason !== 'powered-off');
  if (notable.length > 0) {
    lines.push(
      `Autopilot was suspended: ${notable.map((entry) => `${REASON_TEXT[entry.reason]} from ${time(entry.firstAt)}`).join('; ')}.`,
    );
  }
  if (autopilot.failures > 0)
    lines.push(`${String(autopilot.failures)} Autopilot change(s) could not be sent to the Pod.`);
  return lines;
}
