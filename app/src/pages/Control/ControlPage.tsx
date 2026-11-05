import { useQuery } from '@tanstack/react-query';
import { AutopilotBadge } from '@/components/autopilot/AutopilotBadge';
import { MorningBrief } from '@/components/autopilot/MorningBrief';
import { Thermometer } from 'lucide-react';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { SideSwitch } from '@/components/SideSwitch';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useTRPC } from '@/lib/trpc';
import { useSelectedSide } from '@/state/useSelectedSide';
import { AlarmDismissal } from './AlarmDismissal.tsx';
import { AlarmNotice } from './AlarmNotice.tsx';
import { AwayNotice, PrimingNotice, WaterNotice } from './Notices.tsx';
import { PowerButton } from './PowerButton.tsx';
import { TemperatureControl } from './TemperatureControl.tsx';
import { useDeviceStatus } from './useDeviceStatus.ts';

export function ControlPage() {
  const trpc = useTRPC();
  const { side } = useSelectedSide();
  const status = useDeviceStatus();
  const settings = useQuery(trpc.settings.get.queryOptions());
  const sideStatus = status.data?.[side];
  const away = settings.data?.[side].awayMode ?? false;
  const badge = status.isPending
    ? 'Connecting'
    : status.isError
      ? 'Offline'
      : sideStatus?.isOn
        ? 'Active'
        : 'Standby';

  return (
    <div className="flex flex-col gap-4">
      <h1 className="sr-only">Control</h1>
      <SideSwitch showTemperature />
      <Card>
        <CardContent className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-medium">
              <Thermometer aria-hidden className="text-muted-foreground size-4" />
              Bed temperature
            </h2>
            <Badge variant={badge === 'Active' ? 'default' : 'secondary'}>{badge}</Badge>
          </div>
          {sideStatus ? (
            <>
              <TemperatureControl
                key={side}
                side={side}
                status={sideStatus}
                format={settings.data?.temperatureFormat ?? 'fahrenheit'}
                away={away}
              />
              {!away && <PowerButton key={side} side={side} isOn={sideStatus.isOn} />}
            </>
          ) : status.isError ? (
            <>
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
            </>
          ) : (
            <Skeleton className="mx-auto aspect-square w-full max-w-80 rounded-full" />
          )}
        </CardContent>
      </Card>
      <ErrorBoundary label="Autopilot">
        <AutopilotBadge
          side={side}
          temperatureFormat={settings.data?.temperatureFormat ?? 'fahrenheit'}
        />
        <MorningBrief side={side} />
      </ErrorBoundary>
      <div className="flex flex-col gap-3">
        {status.data?.isPriming === true && <PrimingNotice />}
        <ErrorBoundary label="The alarm notice">
          <AlarmNotice side={side} />
        </ErrorBoundary>
        {settings.data && <AwayNotice settings={settings.data} side={side} />}
        {status.data && <WaterNotice waterLevel={status.data.waterLevel} />}
      </div>
      <AlarmDismissal side={side} vibrating={sideStatus?.isAlarmVibrating ?? false} />
    </div>
  );
}
