// Biometrics job statuses (services.get), with Run for the jobs the server can start on demand.
import type { ServiceStatus, Services, Side, StatusInfo } from '@free-sleep/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Play } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useTRPC } from '@/lib/trpc';
import { formatDateTime } from '@/lib/time';

type JobKey = keyof Services['biometrics']['jobs'];
type RunnableJob = { job: 'analyzeSleep' | 'calibrate'; side: Side };

const JOB_ORDER: readonly JobKey[] = [
  'installation',
  'stream',
  'analyzeSleepLeft',
  'analyzeSleepRight',
  'calibrateLeft',
  'calibrateRight',
];

const RUNNABLE: Partial<Record<JobKey, RunnableJob>> = {
  analyzeSleepLeft: { job: 'analyzeSleep', side: 'left' },
  analyzeSleepRight: { job: 'analyzeSleep', side: 'right' },
  calibrateLeft: { job: 'calibrate', side: 'left' },
  calibrateRight: { job: 'calibrate', side: 'right' },
};

const STATUS_LABEL: Record<ServiceStatus, string> = {
  not_started: 'Not started',
  started: 'Started',
  restarting: 'Restarting',
  retrying: 'Retrying',
  failed: 'Failed',
  healthy: 'Healthy',
};

function JobRow({
  info,
  runnable,
  timeZone,
}: {
  info: StatusInfo;
  runnable: RunnableJob | undefined;
  timeZone: string | undefined;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const run = useMutation(
    trpc.jobs.run.mutationOptions({
      onSettled: () => queryClient.invalidateQueries({ queryKey: trpc.services.get.queryKey() }),
    }),
  );
  const updatedAt = info.timestamp ? Date.parse(info.timestamp) : Number.NaN;

  return (
    <li className="flex flex-col gap-1 border-b py-3">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-medium">{info.name}</h3>
        <Badge
          variant={info.status === 'failed' ? 'destructive' : 'secondary'}
          className="h-6 shrink-0 px-2.5"
        >
          {STATUS_LABEL[info.status]}
        </Badge>
      </div>
      <p className="text-muted-foreground text-sm">{info.description}</p>
      {info.message && (
        <p className="text-destructive text-sm break-words whitespace-pre-wrap">
          Error: {info.message}
        </p>
      )}
      {run.isError && (
        <p role="alert" className="text-destructive text-sm">
          Could not start: {run.error.message}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {!Number.isNaN(updatedAt) && timeZone !== undefined && (
          <p className="text-muted-foreground text-xs tabular-nums">
            {formatDateTime(Math.floor(updatedAt / 1000), timeZone)}
          </p>
        )}
        {runnable && (
          <Button
            variant="outline"
            className="ml-auto min-h-11 px-4"
            aria-label={`Run ${info.name}`}
            disabled={run.isPending || info.status === 'started'}
            onClick={() => {
              run.mutate(runnable);
            }}
          >
            <Play aria-hidden />
            Run
          </Button>
        )}
      </div>
    </li>
  );
}

export function JobList({ refreshMs }: { refreshMs: number }) {
  const trpc = useTRPC();
  const services = useQuery({ ...trpc.services.get.queryOptions(), refetchInterval: refreshMs });
  const settings = useQuery(trpc.settings.get.queryOptions());

  return (
    <section aria-labelledby="jobs-heading" className="flex flex-col gap-2">
      <h2 id="jobs-heading" className="text-lg font-semibold">
        Biometrics jobs
      </h2>
      {services.isPending && <Skeleton className="h-40" />}
      {services.isError && (
        <p role="alert" className="text-destructive text-sm">
          Could not load jobs: {services.error.message}
        </p>
      )}
      {services.data && (
        <ul aria-label="Biometrics jobs" className="border-t">
          {JOB_ORDER.map((key) => (
            <JobRow
              key={key}
              info={services.data.biometrics.jobs[key]}
              runnable={RUNNABLE[key]}
              timeZone={settings.data?.timeZone}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
