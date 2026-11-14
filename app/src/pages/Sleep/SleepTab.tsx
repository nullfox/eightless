import type { TemperatureFormat } from '@free-sleep/shared';
import { useQuery } from '@tanstack/react-query';
import { AutopilotTimeline } from '@/components/autopilot/AutopilotTimeline';
import { MorningBrief } from '@/components/autopilot/MorningBrief';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { SideSwitch } from '@/components/SideSwitch';
import { Skeleton } from '@/components/ui/skeleton';
import { useTRPC } from '@/lib/trpc';
import { useSelectedSide } from '@/state/useSelectedSide';
import { ScheduleOverlay } from './ScheduleOverlay.tsx';
import { SleepWeek } from './SleepWeek.tsx';

/** Last night's brief and tonight's Autopilot timeline for the selected side. */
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
export function SleepTab() {
  const trpc = useTRPC();
  const settings = useQuery(trpc.settings.get.queryOptions());

  return (
    <div className="flex flex-col gap-4.5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="shrink-0 text-[30px] font-semibold tracking-[-0.03em]">Sleep</h1>
        <SideSwitch />
      </div>
      {settings.data ? (
        <ErrorBoundary label="Sleep">
          <SleepWeek timeZone={settings.data.timeZone} />
          <ScheduleOverlay
            timeZone={settings.data.timeZone}
            temperatureFormat={settings.data.temperatureFormat}
          />
          <AutopilotNight
            timeZone={settings.data.timeZone}
            temperatureFormat={settings.data.temperatureFormat}
          />
        </ErrorBoundary>
      ) : (
        <Skeleton className="h-64 rounded-[22px]" />
      )}
    </div>
  );
}
