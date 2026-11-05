// What a tap does, from the side's tap settings. Alarm taps (snooze/dismiss) are not implemented,
// as before (HANDOFF.md section 12: default stay skipped).
import {
  TEMPERATURE_F,
  type Gesture,
  type Settings,
  type Side,
  type Tap,
} from '@free-sleep/shared';
import type { PodStatus } from '../driver/podDriver.ts';
import type { DeviceService } from './deviceService.ts';

export type GestureAction =
  | { kind: 'set-target'; targetTemperatureF: number }
  | { kind: 'skip'; reason: 'alarm-taps-not-supported' | 'at-temperature-limit' };

/** Pure: the new target for a temperature tap, rounded to whole °F; at a limit the tap does nothing. */
export function gestureAction(tap: Tap, currentTargetF: number): GestureAction {
  if (tap.type === 'alarm') return { kind: 'skip', reason: 'alarm-taps-not-supported' };
  const change = tap.change === 'increment' ? tap.amount : -tap.amount;
  const targetTemperatureF = Math.round(currentTargetF + change);
  if (targetTemperatureF < TEMPERATURE_F.min || targetTemperatureF > TEMPERATURE_F.max) {
    return { kind: 'skip', reason: 'at-temperature-limit' };
  }
  return { kind: 'set-target', targetTemperatureF };
}

export async function handleGesture(
  event: { side: Side; gesture: Gesture },
  deps: { settings: Settings; status: PodStatus; deviceService: DeviceService },
): Promise<GestureAction> {
  const action = gestureAction(
    deps.settings[event.side].taps[event.gesture],
    deps.status[event.side].targetTemperatureF,
  );
  if (action.kind === 'set-target') {
    await deps.deviceService.updateSide(event.side, {
      targetTemperatureF: action.targetTemperatureF,
    });
  }
  return action;
}
