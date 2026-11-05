import type { Side } from '@free-sleep/shared';
import { useQuery } from '@tanstack/react-query';
import { AutopilotBadge } from '@/components/autopilot/AutopilotBadge';
import { MorningBrief } from '@/components/autopilot/MorningBrief';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useTRPC } from '@/lib/trpc';
import { useSelectedSide } from '@/state/useSelectedSide';
import { AlarmDismissal } from './AlarmDismissal.tsx';
import { AlarmNotice } from './AlarmNotice.tsx';
import { AwayCard } from './AwayCard.tsx';
import { Backdrop } from './Backdrop.tsx';
import { AwayNotice, PrimingNotice, WaterNotice } from './Notices.tsx';
import { PowerButton, SleepAnalysisNotice, usePowerToggle } from './PowerButton.tsx';
import { SidesCard } from './SidesCard.tsx';
import { SideTabs } from './SideTabs.tsx';
import { TemperatureControl } from './TemperatureControl.tsx';
import { TonightCard, TonightStrip } from './Tonight.tsx';
import { useDeviceStatus } from './useDeviceStatus.ts';

/** The Temperature page. Everything below is per side, so switching sides starts it afresh. */
export function ControlPage() {
  const { side } = useSelectedSide();
  return <SideControl key={side} side={side} />;
}

function SideControl({ side }: { side: Side }) {
  const trpc = useTRPC();
  const status = useDeviceStatus();
  const settings = useQuery(trpc.settings.get.queryOptions());
  const sideStatus = status.data?.[side];
  const away = settings.data?.[side].awayMode ?? false;
  const format = settings.data?.temperatureFormat ?? 'fahrenheit';
  const power = usePowerToggle(side, sideStatus?.isOn ?? false);

  // The controls, or what stands in for them; TemperatureControl paints its own backdrop.
  const main = away ? (
    <AwayCard side={side} />
  ) : sideStatus ? (
    <TemperatureControl side={side} status={sideStatus} format={format} />
  ) : status.isError ? (
    <div className="mt-10 flex flex-col gap-3">
      <Alert variant="destructive">
        <AlertDescription>Unable to reach your Pod. Try connecting again.</AlertDescription>
      </Alert>
      <Button
        className="min-h-12 w-full"
        onClick={() => {
          void status.refetch();
        }}
      >
        Reconnect
      </Button>
    </div>
  ) : (
    <div className="mt-10 flex flex-col items-center gap-6">
      <Skeleton className="h-40 w-56" />
      <Skeleton className="h-18 w-full" />
      <Skeleton className="h-16 w-full" />
    </div>
  );

  return (
    <div className="grid gap-12 min-[900px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      {(away || !sideStatus) && <Backdrop temperatureF={undefined} />}
      <div className="flex min-w-0 flex-col">
        <h1 className="sr-only">Temperature</h1>
        {/* A grid, so long side names shrink and cut off rather than push the power button out. */}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4">
          <SideTabs settings={settings.data} status={status.data} />
          {!away && sideStatus && <PowerButton power={power} />}
        </div>
        {main}
        {sideStatus && settings.data && (
          <div className="min-[900px]:hidden">
            <TonightStrip
              side={side}
              status={sideStatus}
              timeZone={settings.data.timeZone}
              format={format}
            />
          </div>
        )}
        <div className="mt-6 flex flex-col gap-3 empty:hidden">
          <SleepAnalysisNotice power={power} />
          <ErrorBoundary label="Autopilot">
            <AutopilotBadge side={side} temperatureFormat={format} />
            <MorningBrief side={side} />
          </ErrorBoundary>
          {status.data?.isPriming === true && <PrimingNotice />}
          <ErrorBoundary label="The alarm notice">
            <AlarmNotice side={side} />
          </ErrorBoundary>
          {settings.data && <AwayNotice settings={settings.data} side={side} />}
          {status.data && <WaterNotice waterLevel={status.data.waterLevel} />}
        </div>
      </div>
      {status.data && settings.data && sideStatus && (
        <div className="hidden min-w-0 flex-col gap-4 pt-1 min-[900px]:flex">
          <SidesCard settings={settings.data} status={status.data} />
          <TonightCard
            side={side}
            status={sideStatus}
            timeZone={settings.data.timeZone}
            format={format}
          />
        </div>
      )}
      <AlarmDismissal side={side} vibrating={sideStatus?.isAlarmVibrating ?? false} />
    </div>
  );
}
