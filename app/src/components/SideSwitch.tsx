import { SIDES, type Side } from '@free-sleep/shared';
import { useQuery } from '@tanstack/react-query';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { formatTemperature } from '@/lib/temperature';
import { useTRPC } from '@/lib/trpc';
import { useSelectedSide } from '@/state/useSelectedSide';
import { useDeviceStatusOptions } from '@/lib/deviceStatus';

const isSide = (value: string): value is Side => SIDES.some((side) => side === value);
const LEFT_TO_RIGHT: readonly Side[] = ['left', 'right'];

/**
 * Picks the bed side every page works on (uiStore): a white pill on the chosen side's name.
 * Optionally shows the other side's target.
 */
export function SideSwitch({ showTemperature = false }: { showTemperature?: boolean }) {
  const trpc = useTRPC();
  const { side, setSide } = useSelectedSide();
  const settings = useQuery(trpc.settings.get.queryOptions());
  const status = useQuery({ ...useDeviceStatusOptions(), enabled: showTemperature });

  return (
    <ToggleGroup
      type="single"
      variant="default"
      spacing={0}
      value={side}
      onValueChange={(value) => {
        if (isSide(value)) setSide(value);
      }}
      aria-label="Bed side"
      className="w-auto min-w-0"
    >
      {LEFT_TO_RIGHT.map((bedSide) => {
        const name = settings.data?.[bedSide].name ?? (bedSide === 'left' ? 'Left' : 'Right');
        const sideStatus = status.data?.[bedSide];
        return (
          <ToggleGroupItem
            key={bedSide}
            value={bedSide}
            variant="default"
            className="max-w-40 min-w-0 flex-initial gap-2 px-4 text-sm"
          >
            <span className="min-w-0 truncate">{name}</span>
            {showTemperature && sideStatus && side !== bedSide && (
              <span className="text-muted-foreground text-xs">
                {sideStatus.isOn
                  ? formatTemperature(
                      sideStatus.targetTemperatureF,
                      settings.data?.temperatureFormat ?? 'fahrenheit',
                    )
                  : 'Off'}
              </span>
            )}
          </ToggleGroupItem>
        );
      })}
    </ToggleGroup>
  );
}
