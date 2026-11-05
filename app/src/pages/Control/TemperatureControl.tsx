import {
  TEMPERATURE_F,
  type Side,
  type SideStatus,
  type TemperatureFormat,
} from '@free-sleep/shared';
import { useQuery } from '@tanstack/react-query';
import { Minus, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { formatTemperature, temperatureColor } from '@/lib/temperature';
import { formatDateTime, formatTime } from '@/lib/time';
import { useTRPC } from '@/lib/trpc';
import { TemperatureDial } from './TemperatureDial.tsx';
import { useSetSide } from './useDeviceStatus.ts';
import { DAY_SECONDS, useUpcomingEvents } from './useUpcomingEvents.ts';

type Props = { side: Side; status: SideStatus; format: TemperatureFormat; away: boolean };

/** How long the +/- buttons wait after the last tap before sending, as the old app did. */
export const TAP_BATCH_MS = 2000;

/** The dial, the +/- buttons and the target/current read-out for one side. */
export function TemperatureControl({ side, status, format, away }: Props) {
  const setSide = useSetSide();
  // A target the user has picked that the Pod has not confirmed yet.
  const [adjusting, setAdjusting] = useState<number>();
  const shown = adjusting ?? status.targetTemperatureF;
  const disabled = !status.isOn || away;
  // +/- taps waiting to be sent as one change.
  const pendingTaps = useRef<{ side: Side; value: number; timer: ReturnType<typeof setTimeout> }>(
    undefined,
  );

  const send = (target: Side, value: number) => {
    setSide.mutate(
      { side: target, targetTemperatureF: value },
      {
        onSettled: () => {
          setAdjusting(undefined);
        },
      },
    );
  };

  /** Sends the batched taps now, if any. */
  const flushTaps = () => {
    const pending = pendingTaps.current;
    if (pending === undefined) return;
    clearTimeout(pending.timer);
    pendingTaps.current = undefined;
    send(pending.side, pending.value);
  };

  // Taps still waiting when the side changes or the page closes are sent, not dropped.
  useEffect(() => flushTaps, [side]); // eslint-disable-line react-hooks/exhaustive-deps

  const commit = (value: number) => {
    if (pendingTaps.current !== undefined) clearTimeout(pendingTaps.current.timer);
    pendingTaps.current = undefined;
    if (value === status.targetTemperatureF) {
      setAdjusting(undefined);
      return;
    }
    setAdjusting(value);
    send(side, value);
  };

  const tap = (value: number) => {
    setAdjusting(value);
    if (pendingTaps.current !== undefined) clearTimeout(pendingTaps.current.timer);
    pendingTaps.current = { side, value, timer: setTimeout(flushTaps, TAP_BATCH_MS) };
  };

  return (
    <div className="relative">
      <TemperatureDial
        value={shown}
        currentTemperatureF={status.currentTemperatureF}
        format={format}
        disabled={disabled}
        onChange={setAdjusting}
        onCommit={commit}
      >
        <Readout
          side={side}
          status={status}
          shown={shown}
          format={format}
          adjusting={adjusting !== undefined}
        />
      </TemperatureDial>
      {!disabled && (
        <div className="absolute inset-x-0 bottom-[4%] flex justify-center gap-24">
          <Button
            variant="outline"
            className="size-12 rounded-full"
            aria-label="Decrease temperature"
            disabled={shown <= TEMPERATURE_F.min}
            onClick={() => {
              tap(shown - 1);
            }}
          >
            <Minus className="size-5" />
          </Button>
          <Button
            variant="outline"
            className="size-12 rounded-full"
            aria-label="Increase temperature"
            disabled={shown >= TEMPERATURE_F.max}
            onClick={() => {
              tap(shown + 1);
            }}
          >
            <Plus className="size-5" />
          </Button>
        </div>
      )}
    </div>
  );
}

type ReadoutProps = {
  side: Side;
  status: SideStatus;
  shown: number;
  format: TemperatureFormat;
  adjusting: boolean;
};

function Readout({ side, status, shown, format, adjusting }: ReadoutProps) {
  const trpc = useTRPC();
  const settings = useQuery(trpc.settings.get.queryOptions());
  const upcoming = useUpcomingEvents();
  const direction =
    shown < status.currentTemperatureF ? 'Cool' : shown > status.currentTemperatureF ? 'Warm' : '';
  const verb = direction === '' ? '' : adjusting ? `${direction} to` : `${direction}ing to`;

  const nextKind = status.isOn ? 'power-off' : 'power-on';
  const nextPower = upcoming.data?.find((event) => event.kind === nextKind && event.side === side);
  const timeZone = settings.data?.timeZone;
  const withinDay =
    nextPower !== undefined && nextPower.at - upcoming.dataUpdatedAt / 1000 < DAY_SECONDS;

  return (
    <>
      <p className="text-muted-foreground min-h-5 text-sm">{status.isOn ? verb : ''}</p>
      <p className="text-6xl font-medium tracking-tighter tabular-nums">
        {status.isOn ? formatTemperature(shown, format) : 'Off'}
      </p>
      {status.isOn && (
        <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
          <span
            aria-hidden
            className="size-1.5 rounded-full"
            style={{ backgroundColor: temperatureColor(shown) }}
          />
          Currently {formatTemperature(status.currentTemperatureF, format)}
        </p>
      )}
      {nextPower && timeZone && (
        <p className="text-muted-foreground mt-1 text-xs">
          {status.isOn ? 'Turns off' : 'Turns on'}{' '}
          {withinDay
            ? `at ${formatTime(nextPower.at, timeZone)}`
            : formatDateTime(nextPower.at, timeZone)}
        </p>
      )}
    </>
  );
}
