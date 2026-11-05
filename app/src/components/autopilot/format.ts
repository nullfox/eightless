import type { AutopilotDecisionRow, TemperatureFormat } from '@free-sleep/shared';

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
  'manual-override': 'manual change',
  paused: 'paused tonight',
  'no-schedule': 'no schedule',
  'clock-not-set': 'clock not set',
};
