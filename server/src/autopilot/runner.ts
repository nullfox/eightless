// Runs Autopilot every few minutes per side: gathers inputs, calls decide(), applies a
// change through the device service, and records one decision row per evaluation.
import {
  MANUAL_HOLD_SECONDS,
  PROFILE_PARAMETERS,
  type ManualHold,
  type Schedules,
  type Settings,
  type Side,
  type SuspendReason,
} from '@free-sleep/shared';
import { DateTime } from 'luxon';
import type { Db } from '../db/connection.ts';
import {
  getAutopilotConfig,
  latestDecision,
  pruneDecisions,
  recordDecision,
} from '../db/repositories/autopilot.ts';
import { listVitals } from '../db/repositories/metrics.ts';
import { presenceEventsAround } from '../db/repositories/presenceEvents.ts';
import type { AlarmExecutor } from '../device/alarm.ts';
import type { DeviceService } from '../device/deviceService.ts';
import type { PodDriver } from '../driver/podDriver.ts';
import { isSystemDateValid } from '../scheduling/clock.ts';
import { nightEnd, scheduledTargetAt } from './baseline.ts';
import { decide, INITIAL_STATE, type ControllerState } from './decide.ts';
import { presenceAt, sleepOnsetAt } from './presence.ts';

const HOUR = 3600;

/** When Autopilot may act again after a manual change at `now`. */
export function manualHoldUntil(
  hold: ManualHold,
  now: number,
  nextScheduleEventAt: number | undefined,
): number {
  if (hold === 'until-schedule-change') return Math.max(now + HOUR, nextScheduleEventAt ?? 0);
  return now + MANUAL_HOLD_SECONDS[hold];
}
const RETENTION_SECONDS = 180 * 86_400;

export type AutopilotHealth = Partial<Record<Side, { at: number; error: string | undefined }>>;

export type AutopilotDeps = {
  db: Db;
  driver: Pick<PodDriver, 'getStatus'>;
  deviceService: DeviceService;
  alarms: Pick<AlarmExecutor, 'isVibrating'>;
  now: () => number;
  loadContext: () => { settings: Settings; schedules: Schedules };
};

function temperaturePauseActive(settings: Settings, side: Side, now: number): boolean {
  const override = settings[side].scheduleOverrides.temperatureSchedules;
  if (!override.disabled) return false;
  if (override.expiresAt === '') return true;
  return now < DateTime.fromISO(override.expiresAt, { setZone: true }).toSeconds();
}

export class AutopilotRunner {
  private readonly deps: AutopilotDeps;
  private readonly state: AutopilotHealth = {};
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  constructor(deps: AutopilotDeps) {
    this.deps = deps;
    pruneDecisions(deps.db, deps.now() - RETENTION_SECONDS);
  }

  health(): AutopilotHealth {
    return this.state;
  }

  async tick(): Promise<void> {
    for (const side of ['left', 'right'] as const) {
      try {
        await this.evaluate(side);
      } catch (error) {
        this.state[side] = {
          at: this.deps.now(),
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }
  }

  start(intervalMs: number): void {
    if (this.running) return;
    this.running = true;
    const loop = async () => {
      await this.tick();
      if (this.running) this.timer = setTimeout(() => void loop(), intervalMs);
    };
    void loop();
  }

  stop(): void {
    this.running = false;
    clearTimeout(this.timer);
  }

  /** One evaluation for one side. */
  async evaluate(side: Side): Promise<void> {
    const { db, now: clock } = this.deps;
    const now = clock();
    const config = getAutopilotConfig(db, side);
    const previous = latestDecision(db, side, now - 16 * HOUR);
    const context = this.deps.loadContext();
    const podStatus = await this.deps.driver.getStatus();
    const status = podStatus[side];
    const baselineF = scheduledTargetAt(context, side, now);

    if (config.mode === 'off') {
      await this.restoreAfterDisable(
        side,
        previous,
        status.targetTemperatureF,
        status.currentTemperatureF,
        baselineF,
      );
      return;
    }

    // A dry run decides exactly as an active side would but sends nothing, so the bed stays where
    // the schedule put it. `deviceTargetF` is then the target Autopilot would have left it at.
    const dryRun = config.mode === 'dry-run';
    if (dryRun)
      await this.restoreAfterDisable(
        side,
        previous,
        status.targetTemperatureF,
        status.currentTemperatureF,
        baselineF,
      );
    const parameters = { ...PROFILE_PARAMETERS[config.profile], maxDeltaF: config.maxDeltaF };
    let state: ControllerState = previous?.state ?? INITIAL_STATE;
    // What an earlier dry run "set" was never sent; going live starts from the real target.
    if (!dryRun && previous?.row.dryRun === true) state = { ...state, lastAppliedTargetF: null };
    const realTargetF = status.targetTemperatureF;
    const deviceTargetF =
      dryRun &&
      previous?.row.dryRun === true &&
      previous.row.baselineF === baselineF &&
      state.lastAppliedTargetF !== null
        ? state.lastAppliedTargetF
        : realTargetF;
    const settings = context.settings;
    const end = nightEnd(context, side, now);

    // The real target moved to something that is neither the schedule nor, for a live side, what
    // Autopilot set, nor (as last tick) the value someone already set by hand.
    const changedByHand = dryRun
      ? realTargetF !== baselineF && realTargetF !== previous?.row.deviceTargetF
      : realTargetF !== baselineF && realTargetF !== state.lastAppliedTargetF;
    let suspension: SuspendReason | undefined;
    if (!isSystemDateValid(now)) suspension = 'clock-not-set';
    else if (!status.isOn) suspension = 'powered-off';
    else if (settings[side].awayMode) suspension = 'away';
    else if (temperaturePauseActive(settings, side, now)) suspension = 'schedule-override';
    else if (this.deps.alarms.isVibrating(side)) suspension = 'alarm-active';
    // Priming runs the water loop on its own; a target it moves is not a manual change.
    else if (podStatus.isPriming) suspension = 'priming';
    else if (config.pausedUntil > now) suspension = 'paused';
    else if (baselineF === undefined) suspension = 'no-schedule';
    else if (now < state.manualSuspendUntil) suspension = 'manual-override';
    else if (changedByHand) {
      state = {
        ...state,
        manualSuspendUntil: manualHoldUntil(config.manualHold, now, end.nextEventAt),
        lastAppliedTargetF: realTargetF,
      };
      suspension = 'manual-override';
    }

    const events = presenceEventsAround(db, side, { from: now - 16 * HOUR, to: now });
    const presence = presenceAt(events, now);
    const sleepOnset = sleepOnsetAt(events, now, parameters.absentResetMin * 60);
    const heartRates = listVitals(db, {
      side,
      from: sleepOnset ?? now - 12 * HOUR,
      to: now,
    }).flatMap((row) =>
      row.heartRate !== null && row.heartRate > 0
        ? [{ timestamp: row.timestamp, heartRate: row.heartRate }]
        : [],
    );
    const inputs = {
      now,
      baselineF: baselineF ?? deviceTargetF,
      deviceTargetF,
      present: presence.present,
      absentForSeconds: presence.present || presence.since === undefined ? 0 : now - presence.since,
      sleepOnset,
      plannedWake: end.plannedWake,
      alarm: end.alarm,
      heartRates,
    };
    const decision = decide({ ...inputs, parameters, rules: config.rules, suspension, state });

    const base = {
      side,
      decidedAt: now,
      baselineF: baselineF ?? null,
      // What the Pod really holds; for a dry run the target Autopilot would have left it at is
      // in `inputs`.
      deviceTargetF: realTargetF,
      deviceCurrentF: status.currentTemperatureF,
      dryRun,
      inputs: { ...inputs, heartRates: heartRates.length, profile: config.profile },
    };
    if (decision.kind === 'suspended') {
      recordDecision(db, {
        ...base,
        phaseOffsetF: 0,
        reactiveOffsetF: 0,
        preWakeOffsetF: 0,
        offsetF: 0,
        newTargetF: null,
        kind: 'suspended',
        reason: decision.reason,
        applied: false,
        error: null,
        state: decision.state,
      });
      this.state[side] = { at: now, error: undefined };
      return;
    }
    const offsetColumns = {
      phaseOffsetF: decision.offsets.phaseF,
      reactiveOffsetF: decision.offsets.reactiveF,
      preWakeOffsetF: decision.offsets.preWakeF,
      offsetF: decision.offsets.totalF,
    };
    if (decision.kind === 'no-change') {
      recordDecision(db, {
        ...base,
        ...offsetColumns,
        newTargetF: null,
        kind: 'no-change',
        reason: decision.reason,
        applied: false,
        error: null,
        state: decision.state,
      });
      this.state[side] = { at: now, error: undefined };
      return;
    }
    if (dryRun) {
      recordDecision(db, {
        ...base,
        ...offsetColumns,
        newTargetF: decision.targetF,
        kind: 'set-target',
        reason: decision.reason,
        applied: false,
        error: null,
        state: decision.state,
      });
      this.state[side] = { at: now, error: undefined };
      return;
    }
    try {
      await this.deps.deviceService.updateSide(side, { targetTemperatureF: decision.targetF });
      recordDecision(db, {
        ...base,
        ...offsetColumns,
        newTargetF: decision.targetF,
        kind: 'set-target',
        reason: decision.reason,
        applied: true,
        error: null,
        state: decision.state,
      });
      this.state[side] = { at: now, error: undefined };
    } catch (error) {
      // The intended change is still recorded (6.7.6); the next evaluation tries again.
      const message = error instanceof Error ? error.message : String(error);
      const retryState = {
        ...decision.state,
        lastChangeAt: state.lastChangeAt,
        lastAppliedTargetF: state.lastAppliedTargetF,
      };
      recordDecision(db, {
        ...base,
        ...offsetColumns,
        newTargetF: decision.targetF,
        kind: 'set-target',
        reason: decision.reason,
        applied: false,
        error: message,
        state: retryState,
      });
      this.state[side] = { at: now, error: message };
    }
  }

  /**
   * 6.7.5: after Autopilot is turned off (or with no memory of its offset), put the schedule's
   * value back only if Autopilot itself set the current target. A user's own setting is left alone.
   */
  private async restoreAfterDisable(
    side: Side,
    previous: ReturnType<typeof latestDecision>,
    deviceTargetF: number,
    deviceCurrentF: number,
    baselineF: number | undefined,
  ): Promise<void> {
    if (!previous || baselineF === undefined) return;
    const { row } = previous;
    if (
      !row.applied ||
      row.newTargetF === null ||
      row.newTargetF !== deviceTargetF ||
      deviceTargetF === baselineF
    )
      return;
    const now = this.deps.now();
    await this.deps.deviceService.updateSide(side, { targetTemperatureF: baselineF });
    recordDecision(this.deps.db, {
      side,
      decidedAt: now,
      baselineF,
      deviceTargetF,
      deviceCurrentF,
      phaseOffsetF: 0,
      reactiveOffsetF: 0,
      preWakeOffsetF: 0,
      offsetF: 0,
      newTargetF: baselineF,
      kind: 'set-target',
      reason: 'restore-baseline',
      applied: true,
      dryRun: false,
      error: null,
      inputs: { now, baselineF, deviceTargetF },
      state: { ...INITIAL_STATE, lastAppliedTargetF: baselineF },
    });
  }
}
