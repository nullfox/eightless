import type { HealthComponent, HealthStatus } from '@free-sleep/shared';
import { useQuery } from '@tanstack/react-query';
import { Skeleton } from '@/components/ui/skeleton';
import { useTRPC } from '@/lib/trpc';
import { formatDateTime, formatDuration } from '@/lib/time';
import { SettingsGroup } from '../SettingsLayout.tsx';
import { SubpageHeader } from '../SubpageHeader.tsx';
import { HealthHistory } from './HealthHistory.tsx';
import { JobList } from './JobList.tsx';
import { SinceBoot } from './SinceBoot.tsx';
import { StatusChip, type StatusTone } from './StatusChip.tsx';

const REFRESH_MS = 10_000;

const HEALTH_CHIP: Record<HealthStatus, { label: string; tone: StatusTone }> = {
  ok: { label: 'Healthy', tone: 'healthy' },
  degraded: { label: 'Degraded', tone: 'active' },
  failed: { label: 'Failed', tone: 'failed' },
};

function HealthChip({ status }: { status: HealthStatus }) {
  return <StatusChip {...HEALTH_CHIP[status]} />;
}

function ComponentRow({
  component,
  timeZone,
  now,
}: {
  component: HealthComponent;
  timeZone: string | undefined;
  /** Epoch seconds the health was read, to say how long ago the last output was. */
  now: number;
}) {
  return (
    <li className="flex min-h-14.5 items-center gap-3 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h3 className="text-[15px] break-all">{component.name}</h3>
        <p className="text-muted-foreground text-xs break-words">{component.message}</p>
        {component.since !== null && timeZone !== undefined && (
          <p className="text-muted-foreground text-xs tabular-nums">
            Since {formatDateTime(component.since, timeZone)}
          </p>
        )}
        {component.lastOutputAt !== null && (
          <p className="text-muted-foreground text-xs tabular-nums">
            Last output {formatDuration(Math.max(0, now - component.lastOutputAt))} ago
          </p>
        )}
      </div>
      <HealthChip status={component.status} />
    </li>
  );
}

export function StatusPage() {
  const trpc = useTRPC();
  const health = useQuery({ ...trpc.system.health.queryOptions(), refetchInterval: REFRESH_MS });
  const settings = useQuery(trpc.settings.get.queryOptions());
  const timeZone = settings.data?.timeZone;

  return (
    <div className="mx-auto flex w-full max-w-190 flex-col gap-4.5">
      <SubpageHeader title="System status">
        <p className="text-muted-foreground text-[13px] tabular-nums">
          Refreshes every 10 seconds
          {health.dataUpdatedAt > 0 &&
            timeZone !== undefined &&
            ` · Updated ${formatDateTime(Math.floor(health.dataUpdatedAt / 1000), timeZone)}`}
        </p>
        {health.data && (
          <p className="flex items-center gap-2 pt-1 text-sm">
            Overall <HealthChip status={health.data.status} />
          </p>
        )}
      </SubpageHeader>

      <SettingsGroup title="Server health">
        {health.isPending && <Skeleton className="my-4 h-40" />}
        {health.isError && (
          <p role="alert" className="text-destructive py-4 text-sm">
            Could not load health: {health.error.message}
          </p>
        )}
        {health.data && (
          <ul aria-label="Health components" className="flex flex-col divide-y divide-white/8">
            {health.data.components.map((component) => (
              <ComponentRow
                key={component.name}
                component={component}
                timeZone={timeZone}
                now={Math.floor(health.dataUpdatedAt / 1000)}
              />
            ))}
          </ul>
        )}
      </SettingsGroup>

      <HealthHistory timeZone={timeZone} refreshMs={60_000} />

      <SinceBoot timeZone={timeZone} />

      <JobList refreshMs={REFRESH_MS} />
    </div>
  );
}
