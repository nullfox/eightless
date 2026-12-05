import type { AutopilotDecisionRow, Controller, TemperatureFormat } from '@free-sleep/shared';
import { formatTime } from '@/lib/time';

/** A temperature difference: "−2°F" or "−1°C". */
export function formatTemperatureDelta(deltaF: number, format: TemperatureFormat): string {
  const value = format === 'fahrenheit' ? deltaF : Math.round((deltaF * 5) / 9);
  const sign = value > 0 ? '+' : value < 0 ? '−' : '±';
  return `${sign}${String(Math.abs(value))}°${format === 'fahrenheit' ? 'F' : 'C'}`;
}

/** Short words for the badge; the brief has the long ones. */
export const REASON_LABEL: Record<AutopilotDecisionRow['reason'], string> = {
  'phase-curve': 'night curve',
  'elevated-heart-rate': 'restless',
  decay: 'easing back',
  'pre-wake': 'warming for alarm',
  'not-in-bed': 'out of bed',
  'restore-baseline': 'back to schedule',
  'at-target': 'steady',
  'rate-limited': 'waiting',
  disabled: 'off',
  'powered-off': 'side off',
  away: 'away',
  'schedule-override': 'schedule paused',
  'alarm-active': 'alarm',
  priming: 'priming',
  'manual-override': 'manual change',
  paused: 'paused tonight',
  'no-schedule': 'no schedule',
  'clock-not-set': 'clock not set',
};

const SCHEDULE_LABEL = {
  watching: 'Schedule in control, Autopilot watching',
  alarm: 'Alarm in control',
  'schedule-override': 'Schedule paused',
  'no-schedule': 'No schedule for this side',
  'clock-not-set': 'Waiting for the Pod clock',
} as const;

/** Who is setting the side's temperature, in one line for the Control page. */
export function describeController(
  controller: Controller,
  { format, timeZone }: { format: TemperatureFormat; timeZone: string },
): string {
  switch (controller.kind) {
    case 'unknown':
      return 'Autopilot on';
    case 'idle':
      return controller.reason === 'away' ? 'Autopilot idle: away' : 'Autopilot idle: side off';
    case 'you':
      return controller.reason === 'paused'
        ? `Autopilot paused until ${formatTime(controller.until, timeZone)}`
        : `You're in control until ${formatTime(controller.until, timeZone)}`;
    case 'autopilot': {
      const parts = [
        controller.phaseF === 0 ? undefined : REASON_LABEL['phase-curve'],
        controller.reactiveF === 0 ? undefined : REASON_LABEL['elevated-heart-rate'],
        controller.preWakeF === 0 ? undefined : REASON_LABEL['pre-wake'],
      ].filter((part) => part !== undefined);
      return `Autopilot ${formatTemperatureDelta(controller.offsetF, format)}: ${parts.join(', ')}`;
    }
    case 'schedule':
      return SCHEDULE_LABEL[controller.reason];
  }
}

/** The badge in dry run: what Autopilot would be doing, since it sends nothing. */
export function describeDryRun(
  latest: AutopilotDecisionRow | undefined,
  format: TemperatureFormat,
): string {
  if (latest === undefined || latest.kind === 'suspended' || latest.offsetF === 0)
    return 'Dry run: Autopilot would not change anything';
  const parts = [
    latest.phaseOffsetF === 0 ? undefined : REASON_LABEL['phase-curve'],
    latest.reactiveOffsetF === 0 ? undefined : REASON_LABEL['elevated-heart-rate'],
    latest.preWakeOffsetF === 0 ? undefined : REASON_LABEL['pre-wake'],
  ].filter((part) => part !== undefined);
  return `Dry run: would be ${formatTemperatureDelta(latest.offsetF, format)} (${parts.join(', ')}), not sent`;
}
