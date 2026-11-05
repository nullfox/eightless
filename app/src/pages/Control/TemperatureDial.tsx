import { TEMPERATURE_F, type TemperatureFormat } from '@free-sleep/shared';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { formatTemperature, temperatureColor } from '@/lib/temperature';
import {
  DIAL_RADIUS,
  DIAL_SIZE,
  FULL_ARC,
  angleToValue,
  arcPath,
  clampTemperature,
  pointAt,
  polarOf,
  valueToAngle,
} from './dialGeometry.ts';

const KEY_STEPS: Record<string, (value: number) => number> = {
  ArrowUp: (value) => value + 1,
  ArrowRight: (value) => value + 1,
  ArrowDown: (value) => value - 1,
  ArrowLeft: (value) => value - 1,
  PageUp: (value) => value + 5,
  PageDown: (value) => value - 5,
  Home: () => TEMPERATURE_F.min,
  End: () => TEMPERATURE_F.max,
};

type Props = {
  /** The target shown, including an adjustment in progress. */
  value: number;
  currentTemperatureF: number;
  format: TemperatureFormat;
  disabled: boolean;
  /** Every step while dragging or holding a key. */
  onChange: (value: number) => void;
  /** Once, on pointer or key release. */
  onCommit: (value: number) => void;
  children: ReactNode;
};

/**
 * Circular target-temperature slider: drag anywhere on the ring, or use the arrow, Page and
 * Home/End keys. Changes are previewed through onChange and sent once through onCommit on release.
 */
export function TemperatureDial(props: Props) {
  const { value, disabled, onChange, onCommit } = props;
  const color = disabled ? 'var(--muted-foreground)' : temperatureColor(value);
  const handle = pointAt(valueToAngle(value));
  const current = pointAt(valueToAngle(props.currentTemperatureF));

  // The ring and a generous band inside it accept touches; the centre (the label) does not.
  const valueAt = (event: PointerEvent<SVGSVGElement>): number | undefined => {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width === 0) return undefined;
    const scale = DIAL_SIZE / box.width;
    const polar = polarOf((event.clientX - box.left) * scale, (event.clientY - box.top) * scale);
    return polar.distance < DIAL_RADIUS * 0.55 ? undefined : angleToValue(polar.angle);
  };

  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    const next = disabled ? undefined : valueAt(event);
    if (next === undefined) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    onChange(next);
  };
  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const next = valueAt(event);
    if (next !== undefined) onChange(next);
  };
  const onPointerUp = (event: PointerEvent<SVGSVGElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    onCommit(value);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = KEY_STEPS[event.key];
    if (disabled || step === undefined) return;
    event.preventDefault();
    onChange(clampTemperature(step(value)));
  };
  const onKeyUp = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled || KEY_STEPS[event.key] === undefined) return;
    onCommit(value);
  };

  return (
    <div className="relative mx-auto aspect-square w-full max-w-80">
      <div
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label="Target temperature"
        aria-valuemin={TEMPERATURE_F.min}
        aria-valuemax={TEMPERATURE_F.max}
        aria-valuenow={value}
        aria-valuetext={formatTemperature(value, props.format)}
        aria-disabled={disabled}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        className="focus-visible:ring-ring/50 size-full rounded-full outline-none focus-visible:ring-3"
      >
        <svg
          viewBox={`0 0 ${String(DIAL_SIZE)} ${String(DIAL_SIZE)}`}
          aria-hidden
          className={cn('size-full touch-none select-none', !disabled && 'cursor-pointer')}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <path
            d={FULL_ARC}
            fill="none"
            stroke="var(--muted)"
            strokeWidth={14}
            strokeLinecap="round"
          />
          {!disabled && (
            <path
              d={arcPath(valueToAngle(TEMPERATURE_F.min), valueToAngle(value))}
              fill="none"
              stroke={color}
              strokeWidth={14}
              strokeLinecap="round"
            />
          )}
          {!disabled && (
            <>
              <circle cx={current.x} cy={current.y} r={4} fill="var(--foreground)" opacity={0.7} />
              <circle
                cx={handle.x}
                cy={handle.y}
                r={15}
                fill="var(--background)"
                stroke={color}
                strokeWidth={5}
              />
            </>
          )}
        </svg>
      </div>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        {props.children}
      </div>
    </div>
  );
}
