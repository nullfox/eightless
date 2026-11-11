import {
  TEMPERATURE_F,
  type Side,
  type SideStatus,
  type SideUpdate,
  type TemperatureFormat,
} from '@free-sleep/shared';
import { Minus, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { FOCUS_RING } from '@/components/ui/focus';
import { cn } from '@/lib/utils';
import { Backdrop } from './Backdrop.tsx';
import { formatDegrees, heading } from './wording.ts';
import { TemperatureRuler } from './TemperatureRuler.tsx';
import { useSetSide } from './useDeviceStatus.ts';

type Props = { side: Side; status: SideStatus; format: TemperatureFormat };

/** How long the +/- buttons wait after the last tap before sending, as the old app did. */
export const TAP_BATCH_MS = 2000;

/** How long a sent target keeps showing while the Pod has not reported it yet. */
export const CONFIRM_TIMEOUT_MS = 10_000;

/** Fixed one-tap targets (°F). */
const PRESETS = [
  { name: 'Cool', temperatureF: 62 },
  { name: 'Neutral', temperatureF: 80 },
  { name: 'Warm', temperatureF: 95 },
] as const;

const READOUT_LABEL = {
  cooling: ['Cooling to', 'Cool to'],
  warming: ['Warming to', 'Warm to'],
  holding: ['Holding at', 'Hold at'],
} as const;

const ROUND_BUTTON = cn(
  'flex size-16 shrink-0 items-center justify-center rounded-[22px] bg-white/12 transition-colors active:bg-white/18 disabled:opacity-50 [&_svg]:size-7',
  FOCUS_RING,
);

/**
 * The read-out, the ruler, the +/- buttons and the presets for one side, and the page's
 * temperature-coloured background (it follows the target while it is being changed).
 */
export function TemperatureControl({ side, status, format }: Props) {
  const setSide = useSetSide();
  // A target the user has picked, shown until the Pod reports it: the Pod reports a new target
  // a moment after taking it, so a status read just after a change still has the old one.
  const [adjusting, setAdjusting] = useState<{ side: Side; value: number }>();
  const picked = adjusting?.side === side ? adjusting.value : undefined;
  // The Pod reports the pick, so its own target shows from now on. Not while the change is in
  // flight: the status then holds the optimistic copy, not a report from the Pod.
  if (picked !== undefined && !setSide.isPending && status.targetTemperatureF === picked) {
    setAdjusting(undefined);
  }
  const shown = picked ?? status.targetTemperatureF;
  const disabled = !status.isOn;
  // +/- taps waiting to be sent as one change.
  const pendingTaps = useRef<{ side: Side; value: number; timer: ReturnType<typeof setTimeout> }>(
    undefined,
  );

  const send = (update: SideUpdate & { targetTemperatureF: number }) => {
    // Drops the pick if it is still this one; a newer pick keeps showing.
    const drop = () => {
      setAdjusting((current) =>
        current?.side === update.side && current.value === update.targetTemperatureF
          ? undefined
          : current,
      );
    };
    setSide.mutate(update, {
      onError: drop,
      // A change the Pod never reports gives way to what the Pod says.
      onSuccess: () => setTimeout(drop, CONFIRM_TIMEOUT_MS),
    });
  };

  const cancelTaps = () => {
    if (pendingTaps.current !== undefined) clearTimeout(pendingTaps.current.timer);
    pendingTaps.current = undefined;
  };

  /** Sends the batched taps now, if any. */
  const flushTaps = () => {
    const pending = pendingTaps.current;
    if (pending === undefined) return;
    cancelTaps();
    send({ side: pending.side, targetTemperatureF: pending.value });
  };

  // Taps still waiting when the side changes or the page closes are sent, not dropped.
  useEffect(() => flushTaps, [side]); // eslint-disable-line react-hooks/exhaustive-deps

  // The ruler moving supersedes waiting taps.
  const preview = (value: number) => {
    cancelTaps();
    setAdjusting({ side, value });
  };

  const commit = (value: number) => {
    cancelTaps();
    if (value === status.targetTemperatureF) {
      setAdjusting(undefined);
      return;
    }
    setAdjusting({ side, value });
    send({ side, targetTemperatureF: value });
  };

  const tap = (value: number) => {
    setAdjusting({ side, value });
    cancelTaps();
    pendingTaps.current = { side, value, timer: setTimeout(flushTaps, TAP_BATCH_MS) };
  };

  // A preset also turns the side on, in the same change.
  const choosePreset = (value: number) => {
    cancelTaps();
    setAdjusting({ side, value });
    send(
      status.isOn
        ? { side, targetTemperatureF: value }
        : { side, isOn: true, targetTemperatureF: value },
    );
  };

  const label =
    READOUT_LABEL[heading(shown, status.currentTemperatureF)][picked === undefined ? 0 : 1];

  return (
    <div className="flex flex-col">
      <Backdrop temperatureF={status.isOn ? shown : undefined} />
      <div className="mt-10 flex flex-col items-center gap-1 text-center min-[900px]:mt-16">
        <p className="min-h-4.5 font-mono text-xs tracking-[0.14em] text-white/80 uppercase">
          {status.isOn ? label : 'Standby'}
        </p>
        <p className="text-[156px] leading-[0.95] font-medium tracking-[-0.07em] tabular-nums min-[900px]:text-[200px]">
          {status.isOn ? formatDegrees(shown, format) : 'Off'}
        </p>
        <p className="min-h-5 text-[15px] text-white/80">
          Bed is {formatDegrees(status.currentTemperatureF, format)}
        </p>
      </div>
      <TemperatureRuler
        value={shown}
        format={format}
        disabled={disabled}
        onChange={preview}
        onCommit={commit}
        className="-mx-5 mt-10 min-[900px]:mx-0 min-[900px]:mt-11 min-[900px]:rounded-[18px]"
      />
      <div className="mt-5.5 flex items-center gap-2.5">
        <button
          type="button"
          className={ROUND_BUTTON}
          aria-label="Decrease temperature"
          disabled={disabled || shown <= TEMPERATURE_F.min}
          onClick={() => {
            tap(shown - 1);
          }}
        >
          <Minus aria-hidden />
        </button>
        <div className="grid flex-1 grid-cols-3 gap-1.5">
          {PRESETS.map((preset) => {
            const selected = status.isOn && shown === preset.temperatureF;
            return (
              <button
                key={preset.name}
                type="button"
                aria-pressed={selected}
                className={cn(
                  'flex h-16 min-w-0 flex-col items-center justify-center gap-0.5 rounded-[18px] transition-colors',
                  selected ? 'bg-white text-[#111111]' : 'bg-white/12 active:bg-white/18',
                  FOCUS_RING,
                )}
                onClick={() => {
                  choosePreset(preset.temperatureF);
                }}
              >
                <span className="text-[15px] font-semibold">
                  {formatDegrees(preset.temperatureF, format)}
                </span>
                <span className="text-[11px] font-medium">{preset.name}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className={ROUND_BUTTON}
          aria-label="Increase temperature"
          disabled={disabled || shown >= TEMPERATURE_F.max}
          onClick={() => {
            tap(shown + 1);
          }}
        >
          <Plus aria-hidden />
        </button>
      </div>
    </div>
  );
}
