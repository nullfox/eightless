import { TEMPERATURE_F, type TemperatureFormat } from '@free-sleep/shared';
import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { FOCUS_RING } from '@/components/ui/focus';
import { formatTemperature } from '@/lib/temperature';
import { cn } from '@/lib/utils';
import { RULER_TICKS, TICK_SPACING_PX, clampTemperature, valueAfterDrag } from './ruler.ts';
import { formatDegrees } from './wording.ts';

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
  format: TemperatureFormat;
  disabled: boolean;
  /** Every step while dragging or holding a key. */
  onChange: (value: number) => void;
  /** Once, on pointer or key release. */
  onCommit: (value: number) => void;
  className?: string;
};

/**
 * A horizontal scale of whole degrees centred on the target: scrub it sideways, or use the
 * arrow, Page and Home/End keys. Steps preview through onChange; one onCommit on release.
 */
export function TemperatureRuler({
  value,
  format,
  disabled,
  onChange,
  onCommit,
  className,
}: Props) {
  // Where the current drag started, in screen pixels and degrees.
  const drag = useRef<{ startX: number; startF: number }>(undefined);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startX: event.clientX, startF: value };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current === undefined) return;
    const next = valueAfterDrag(drag.current.startF, event.clientX - drag.current.startX);
    if (next !== value) onChange(next);
  };
  const onPointerUp = () => {
    if (drag.current === undefined) return;
    drag.current = undefined;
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
    <div
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label="Target temperature"
      aria-valuemin={TEMPERATURE_F.min}
      aria-valuemax={TEMPERATURE_F.max}
      aria-valuenow={value}
      aria-valuetext={formatTemperature(value, format)}
      aria-disabled={disabled}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      className={cn(
        'relative h-18 touch-pan-y overflow-hidden select-none',
        disabled ? 'opacity-30' : 'cursor-ew-resize',
        FOCUS_RING,
        className,
      )}
    >
      {/* The scale slides so the target sits under the fixed centre mark. */}
      <div
        aria-hidden
        className="absolute inset-y-0 left-1/2"
        style={{
          transform: `translateX(${String(-(value - TEMPERATURE_F.min) * TICK_SPACING_PX)}px)`,
        }}
      >
        {RULER_TICKS.map((tick) => {
          const major = tick % 5 === 0;
          const left = (tick - TEMPERATURE_F.min) * TICK_SPACING_PX;
          return (
            <div key={tick}>
              <div
                className={cn(
                  'absolute top-2 -ml-px w-0.5 rounded-[1px]',
                  major ? 'h-7.5 bg-white/75' : 'h-4 bg-white/35',
                )}
                style={{ left }}
              />
              {major && (
                <div
                  className="absolute top-11.5 -ml-5 w-10 text-center font-mono text-[11px] text-white/80"
                  style={{ left }}
                >
                  {formatDegrees(tick, format).replace('°', '')}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div aria-hidden className="absolute top-0 left-1/2 -ml-0.5 h-10.5 w-1 rounded-sm bg-white" />
    </div>
  );
}
