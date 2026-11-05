import type { HealthComponent, HealthStatus } from '@free-sleep/shared';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useTRPC } from '@/lib/trpc';
import { formatDateTime } from '@/lib/time';
import { JobList } from './JobList.tsx';
import { SinceBoot } from './SinceBoot.tsx';

const REFRESH_MS = 10_000;

const HEALTH_META: Record<HealthStatus, { label: string; icon: typeof CheckCircle2 }> = {
  ok: { label: 'OK', icon: CheckCircle2 },
  degraded: { label: 'Degraded', icon: AlertTriangle },
  failed: { label: 'Failed', icon: XCircle },
};

/** A status is always shown as icon + word, never colour alone. */
function HealthBadge({ status }: { status: HealthStatus }) {
  const { label, icon: Icon } = HEALTH_META[status];
  return (
    <Badge
      variant={
        status === 'failed' ? 'destructive' : status === 'degraded' ? 'outline' : 'secondary'
      }
      className="h-6 shrink-0 px-2.5"
    >
      <Icon aria-hidden />
      {label}
    </Badge>
  );
}

function ComponentRow({
  component,
  timeZone,
}: {
  component: HealthComponent;
  timeZone: string | undefined;
}) {
  return (
    <li className="flex flex-col gap-1 border-b py-3">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-medium break-all">{component.name}</h3>
        <HealthBadge status={component.status} />
      </div>
      <p className="text-muted-foreground text-sm break-words">{component.message}</p>
      {component.since !== null && timeZone !== undefined && (
        <p className="text-muted-foreground text-xs tabular-nums">
          Since {formatDateTime(component.since, timeZone)}
        </p>
      )}
    </li>
  );
}

export function StatusPage() {
  const trpc = useTRPC();
  const health = useQuery({ ...trpc.system.health.queryOptions(), refetchInterval: REFRESH_MS });
  const settings = useQuery(trpc.settings.get.queryOptions());
  const timeZone = settings.data?.timeZone;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Status</h1>
        {health.dataUpdatedAt > 0 && timeZone !== undefined && (
          <p className="text-muted-foreground text-xs tabular-nums">
            Updated {formatDateTime(Math.floor(health.dataUpdatedAt / 1000), timeZone)}, refreshes
            every 10 seconds
          </p>
        )}
      </header>

      <section aria-labelledby="health-heading" className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <h2 id="health-heading" className="text-lg font-semibold">
            Server health
          </h2>
          {health.data && (
            <span className="flex items-center gap-2 text-sm">
              Overall <HealthBadge status={health.data.status} />
            </span>
          )}
        </div>
        {health.isPending && <Skeleton className="h-40" />}
        {health.isError && (
          <p role="alert" className="text-destructive text-sm">
            Could not load health: {health.error.message}
          </p>
        )}
        {health.data && (
          <ul aria-label="Health components" className="border-t">
            {health.data.components.map((component) => (
              <ComponentRow key={component.name} component={component} timeZone={timeZone} />
            ))}
          </ul>
        )}
      </section>

      <SinceBoot timeZone={timeZone} />

      <JobList refreshMs={REFRESH_MS} />
    </div>
  );
}
