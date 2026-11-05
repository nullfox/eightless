import type { DeviceStatus, Settings, Side } from '@free-sleep/shared';
import { FOCUS_RING } from '@/components/ui/focus';
import { temperatureColor } from '@/lib/temperature';
import { cn } from '@/lib/utils';
import { useSelectedSide } from '@/state/useSelectedSide';
import { formatDegrees, sideState } from './wording.ts';

const LEFT_TO_RIGHT: readonly Side[] = ['left', 'right'];

/** Wide screens: both sides at a glance; tapping one selects it. */
export function SidesCard({ settings, status }: { settings: Settings; status: DeviceStatus }) {
  const { side: selected, setSide } = useSelectedSide();
  return (
    <div role="group" aria-label="Both sides" className="rounded-[24px] bg-black/20 p-2">
      {LEFT_TO_RIGHT.map((side) => {
        const sideStatus = status[side];
        const { state, active } = sideState(
          sideStatus,
          settings[side].awayMode,
          settings.temperatureFormat,
        );
        return (
          <button
            key={side}
            type="button"
            aria-pressed={side === selected}
            className={cn(
              'flex w-full items-center gap-3.5 rounded-[18px] p-4 text-left',
              side === selected && 'bg-white/10',
              FOCUS_RING,
            )}
            onClick={() => {
              setSide(side);
            }}
          >
            <span
              aria-hidden
              className={cn('size-3 shrink-0 rounded-full', !active && 'bg-white/25')}
              style={
                active
                  ? { backgroundColor: temperatureColor(sideStatus.targetTemperatureF, 0.75) }
                  : undefined
              }
            />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate font-semibold">{settings[side].name}</span>
              <span className="text-[13px] text-white/80">{state}</span>
            </span>
            {active && (
              <span className="text-[28px] font-medium tracking-[-0.04em]">
                {formatDegrees(sideStatus.targetTemperatureF, settings.temperatureFormat)}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
