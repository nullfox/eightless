import { SIDES, type Side } from '@free-sleep/shared';
import type { TemperatureFormat } from '@free-sleep/shared';
import { AutopilotTimeline } from '@/components/autopilot/AutopilotTimeline';
import { MorningBrief } from '@/components/autopilot/MorningBrief';
import { useQuery } from '@tanstack/react-query';
import { Navigate, NavLink, Route, Routes } from 'react-router';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useUiStore } from '@/state/uiStore';
import { LogsPage } from './LogsPage.tsx';
import { SleepPage } from './SleepPage.tsx';

const TABS = [
  { to: 'sleep', label: 'Sleep' },
  { to: 'logs', label: 'Logs' },
] as const;

/** Left side first on screen, as the bed is seen from the foot. */
const SIDE_ORDER: readonly Side[] = [...SIDES].reverse();

function SidePicker({ names }: { names: Record<Side, string> }) {
  const { side, setSide } = useUiStore();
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
  const side = useUiStore((state) => state.side);
  return (
    <>
      <MorningBrief side={side} always />
      <AutopilotTimeline side={side} timeZone={timeZone} temperatureFormat={temperatureFormat} />
    </>
  );
}

export function DataPage() {
  const trpc = useTRPC();
  const settings = useQuery(trpc.settings.get.queryOptions());

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Data</h1>
      <nav aria-label="Data" className="bg-muted grid grid-cols-2 gap-1 rounded-lg p-1">
        {TABS.map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cn(
                'text-muted-foreground focus-visible:ring-ring/50 flex min-h-11 items-center justify-center rounded-md text-sm font-medium outline-none focus-visible:ring-3',
                isActive && 'bg-background text-foreground',
              )
            }
          >
            {label}
          </NavLink>
        ))}
      </nav>
      <Routes>
        <Route index element={<Navigate to="sleep" replace />} />
        <Route
          path="sleep"
          element={
            settings.data ? (
              <ErrorBoundary label="Sleep">
                <SidePicker
                  names={{ left: settings.data.left.name, right: settings.data.right.name }}
                />
                <SleepPage timeZone={settings.data.timeZone} />
                <AutopilotNight
                  timeZone={settings.data.timeZone}
                  temperatureFormat={settings.data.temperatureFormat}
                />
              </ErrorBoundary>
            ) : (
              <Skeleton className="h-64" />
            )
          }
        />
        <Route
          path="logs"
          element={
            <ErrorBoundary label="Logs">
              <LogsPage />
            </ErrorBoundary>
          }
        />
      </Routes>
    </div>
  );
}
