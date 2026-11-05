// Starting and clearing the bed's vibration alarm. Ported from the old executeAlarm: a side in
// away mode or switched off does not alarm unless forced, and vibration lasts at least 10 s.
import type { Settings, Side } from '@free-sleep/shared';
import type { PodDriver } from '../driver/podDriver.ts';

export type AlarmRequest = {
  side: Side;
  vibrationIntensity: number;
  vibrationPattern: 'double' | 'rise';
  durationSeconds: number;
  /** Alarm even when the side is away or off (the old POST /api/alarm `force`). */
  force: boolean;
};

export type AlarmOutcome =
  | { kind: 'started'; vibratingUntil: number }
  | { kind: 'skipped'; reason: 'away-mode' | 'side-off' };

const MINIMUM_DURATION_SECONDS = 10;

export type AlarmExecutor = ReturnType<typeof createAlarmExecutor>;

export function createAlarmExecutor(deps: {
  driver: PodDriver;
  getSettings: () => Settings;
  now: () => number;
}) {
  const vibratingUntil: Record<Side, number> = { left: 0, right: 0 };

  async function trigger(request: AlarmRequest): Promise<AlarmOutcome> {
    const { side, force } = request;
    if (deps.getSettings()[side].awayMode && !force)
      return { kind: 'skipped', reason: 'away-mode' };
    const status = await deps.driver.getStatus();
    if (!status[side].isOn && !force) return { kind: 'skipped', reason: 'side-off' };

    const durationSeconds = Math.max(MINIMUM_DURATION_SECONDS, request.durationSeconds);
    const startAt = deps.now();
    await deps.driver.setAlarm(side, {
      intensity: request.vibrationIntensity,
      pattern: request.vibrationPattern,
      durationSeconds,
      startAt,
    });
    vibratingUntil[side] = startAt + durationSeconds;
    return { kind: 'started', vibratingUntil: vibratingUntil[side] };
  }

  /** Stops vibration (ALARM_CLEAR) and marks the side as no longer vibrating. */
  async function clear(side: Side): Promise<void> {
    await deps.driver.clearAlarm();
    vibratingUntil[side] = 0;
  }

  return { trigger, clear, isVibrating: (side: Side) => deps.now() < vibratingUntil[side] };
}
