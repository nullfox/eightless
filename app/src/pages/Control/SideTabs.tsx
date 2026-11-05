import type { DeviceStatus, Settings, Side } from '@free-sleep/shared';
import { UserRound } from 'lucide-react';
import { FOCUS_RING } from '@/components/ui/focus';
import { cn } from '@/lib/utils';
import { useSelectedSide } from '@/state/useSelectedSide';
import { sideState } from './wording.ts';

const LEFT_TO_RIGHT: readonly Side[] = ['left', 'right'];
const DEFAULT_NAME: Record<Side, string> = { left: 'Left', right: 'Right' };

type Props = {
  settings: Settings | undefined;
  status: DeviceStatus | undefined;
};

/**
 * Both sides by name with a one-line state; tapping one selects it. The selected side is large
 * and white, the other dimmed (still 3:1 for the name and 4.5:1 for the state line on the tint).
 */
export function SideTabs({ settings, status }: Props) {
  const { side: selected, setSide } = useSelectedSide();
  const format = settings?.temperatureFormat ?? 'fahrenheit';
  return (
    <div
      role="group"
      aria-label="Bed side"
      className="grid min-w-0 grid-cols-[minmax(0,auto)_minmax(0,auto)] justify-start gap-6"
    >
      {LEFT_TO_RIGHT.map((side) => {
        const isSelected = side === selected;
        const sideStatus = status?.[side];
        return (
          <button
            key={side}
            type="button"
            aria-pressed={isSelected}
            className={cn(
              'flex min-h-11 min-w-0 flex-col items-start gap-0.5 rounded-lg',
              FOCUS_RING,
            )}
            onClick={() => {
              setSide(side);
            }}
          >
            <span
              className={cn(
                'flex max-w-full items-center gap-1.5 text-[26px] leading-tight font-semibold tracking-[-0.02em]',
                !isSelected && 'text-white/60',
              )}
            >
              <span className="truncate">{settings?.[side].name ?? DEFAULT_NAME[side]}</span>
              {settings?.mySide === side && (
                <>
                  <UserRound aria-hidden className="size-4.5 shrink-0" />
                  <span className="sr-only">(my side)</span>
                </>
              )}
            </span>
            <span
              className={cn(
                'min-h-4 max-w-full truncate font-mono text-xs',
                !isSelected && 'text-white/80',
              )}
            >
              {sideStatus &&
                sideState(sideStatus, settings?.[side].awayMode ?? false, format).label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
