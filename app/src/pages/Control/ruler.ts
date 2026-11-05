// The ruler's scale: whole degrees, a fixed spacing, and what a drag does to the target.
import { TEMPERATURE_F } from '@free-sleep/shared';

/** Pixels between two whole-degree ticks on the ruler. */
export const TICK_SPACING_PX = 12;

/** Every whole °F the ruler shows, 55 to 110. */
export const RULER_TICKS = Array.from(
  { length: TEMPERATURE_F.max - TEMPERATURE_F.min + 1 },
  (_, index) => TEMPERATURE_F.min + index,
);

export function clampTemperature(temperatureF: number): number {
  return Math.min(TEMPERATURE_F.max, Math.max(TEMPERATURE_F.min, temperatureF));
}

/**
 * The target after dragging the ruler sideways by `deltaX` pixels from where it was grabbed.
 * The scale moves with the finger, so dragging left brings higher numbers to the centre.
 */
export function valueAfterDrag(startF: number, deltaX: number): number {
  return clampTemperature(Math.round(startF - deltaX / TICK_SPACING_PX));
}
