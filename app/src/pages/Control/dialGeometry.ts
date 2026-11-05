// Geometry of the circular temperature dial. Angles are degrees clockwise from straight down, so
// the arc runs from bottom-left (minimum) over the top to bottom-right (maximum).
import { TEMPERATURE_F } from '@free-sleep/shared';

export const DIAL_SIZE = 300;
export const DIAL_CENTER = DIAL_SIZE / 2;
export const DIAL_RADIUS = 128;
const ARC_START = 60;
const ARC_END = 300;
const RANGE = TEMPERATURE_F.max - TEMPERATURE_F.min;

export function clampTemperature(temperatureF: number): number {
  return Math.min(TEMPERATURE_F.max, Math.max(TEMPERATURE_F.min, temperatureF));
}

export function valueToAngle(temperatureF: number): number {
  const fraction = (clampTemperature(temperatureF) - TEMPERATURE_F.min) / RANGE;
  return ARC_START + fraction * (ARC_END - ARC_START);
}

/** The nearest whole °F for an angle; angles in the gap at the bottom snap to the closer end. */
export function angleToValue(angle: number): number {
  const onArc = angle < ARC_START ? ARC_START : angle > ARC_END ? ARC_END : angle;
  const fraction = (onArc - ARC_START) / (ARC_END - ARC_START);
  return Math.round(TEMPERATURE_F.min + fraction * RANGE);
}

export function pointAt(angle: number, radius = DIAL_RADIUS): { x: number; y: number } {
  const radians = (angle * Math.PI) / 180;
  return {
    x: DIAL_CENTER - radius * Math.sin(radians),
    y: DIAL_CENTER + radius * Math.cos(radians),
  };
}

/** Angle and distance from the centre of a point in viewBox units. */
export function polarOf(x: number, y: number): { angle: number; distance: number } {
  const deltaX = x - DIAL_CENTER;
  const deltaY = y - DIAL_CENTER;
  const degrees = (Math.atan2(-deltaX, deltaY) * 180) / Math.PI;
  return { angle: (degrees + 360) % 360, distance: Math.hypot(deltaX, deltaY) };
}

/** SVG path for the arc between two angles, drawn clockwise. */
export function arcPath(fromAngle: number, toAngle: number): string {
  const start = pointAt(fromAngle);
  const end = pointAt(toAngle);
  const largeArc = toAngle - fromAngle > 180 ? 1 : 0;
  return `M ${String(start.x)} ${String(start.y)} A ${String(DIAL_RADIUS)} ${String(DIAL_RADIUS)} 0 ${String(largeArc)} 1 ${String(end.x)} ${String(end.y)}`;
}

export const FULL_ARC = arcPath(ARC_START, ARC_END);
