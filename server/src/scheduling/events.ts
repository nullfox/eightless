import type { Side } from '@free-sleep/shared';

export type PlannedEvent = { key: string; at: number } & (
  | { kind: 'power-on'; side: Side; temperatureF: number }
  | { kind: 'power-off'; side: Side }
  | { kind: 'set-temperature'; side: Side; temperatureF: number }
  | {
      kind: 'alarm';
      side: Side;
      vibrationIntensity: number;
      vibrationPattern: 'double' | 'rise';
      durationSeconds: number;
      /** The schedule's alarmTemperature (Autopilot's pre-wake ceiling; the alarm itself does not set it). */
      alarmTemperatureF: number;
    }
  | { kind: 'prime' }
  | { kind: 'reboot' }
  | { kind: 'calibrate'; side: Side }
  | { kind: 'analyze-sleep'; side: Side }
);

export type EventKind = PlannedEvent['kind'];

/** How late an event may still run (HANDOFF.md 7.3). A late alarm is worse than a missed one. */
export const GRACE_SECONDS: Record<EventKind, number> = {
  'power-on': 20 * 60,
  'power-off': 20 * 60,
  'set-temperature': 20 * 60,
  alarm: 2 * 60,
  prime: 30 * 60,
  reboot: 10 * 60,
  calibrate: 60 * 60,
  'analyze-sleep': 6 * 3600,
};

export const MAX_GRACE_SECONDS = Math.max(...Object.values(GRACE_SECONDS));

/**
 * Setting state twice is harmless, so these are recorded after success and retried within grace
 * (at-least-once). Everything else is recorded before it runs (at-most-once).
 */
export const STATE_GROUP: Partial<Record<EventKind, 'power' | 'temperature'>> = {
  'power-on': 'power',
  'power-off': 'power',
  'set-temperature': 'temperature',
};
