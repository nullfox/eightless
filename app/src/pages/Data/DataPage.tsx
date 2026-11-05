import { SIDES, type Side } from '@free-sleep/shared';
import type { TemperatureFormat } from '@free-sleep/shared';
import { AutopilotTimeline } from '@/components/autopilot/AutopilotTimeline';
import { MorningBrief } from '@/components/autopilot/MorningBrief';
import { useQuery } from '@tanstack/react-query';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { useTRPC } from '@/lib/trpc';
import { useSelectedSide } from '@/state/useSelectedSide';
import { SleepPage } from './SleepPage.tsx';

/** Left side first on screen, as the bed is seen from the foot. */
const SIDE_ORDER: readonly Side[] = [...SIDES].reverse();

function SidePicker({ names }: { names: Record<Side, string> }) {
  const { side, setSide } = useSelectedSide();
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      spacing={0}
      aria-label="Side"
      className="w-full"
      value={side}
      onValueChange={(value) => {
        const next = SIDES.find((candidate) => candidate === value);
        if (next) setSide(next);
      }}
    >
      {SIDE_ORDER.map((option) => (
        <ToggleGroupItem key={option} value={option} className="min-h-11 flex-1">
          {names[option]}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** Last night's brief and tonight's Autopilot timeline for the selected side (P8-9, P8-11). */
function AutopilotNight({
  timeZone,
  temperatureFormat,
}: {
  timeZone: string;
  temperatureFormat: TemperatureFormat;
}) {
  const { side } = useSelectedSide();
  return (
    <>
      <MorningBrief side={side} always />
      <AutopilotTimeline side={side} timeZone={timeZone} temperatureFormat={temperatureFormat} />
    </>
  );
}

/** The Sleep tab: the week, the selected night and Autopilot's part in it, for the selected side. */
export function DataPage() {
  const trpc = useTRPC();
  const settings = useQuery(trpc.settings.get.queryOptions());

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Sleep</h1>
      {settings.data ? (
        <ErrorBoundary label="Sleep">
          <SidePicker names={{ left: settings.data.left.name, right: settings.data.right.name }} />
          <SleepPage timeZone={settings.data.timeZone} />
          <AutopilotNight
            timeZone={settings.data.timeZone}
            temperatureFormat={settings.data.temperatureFormat}
          />
        </ErrorBoundary>
      ) : (
        <Skeleton className="h-64" />
      )}
    </div>
  );
}
