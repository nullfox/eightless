// Biometrics job statuses (services.get), with Run for the jobs the server can start on demand.
import type { ServiceStatus, Services, Side, StatusInfo } from '@free-sleep/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useTRPC } from '@/lib/trpc';
import { formatDateTime } from '@/lib/time';
import { SettingsGroup } from '../SettingsLayout.tsx';
import { StatusChip, type StatusTone } from './StatusChip.tsx';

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

const STATUS_CHIP: Record<ServiceStatus, { label: string; tone: StatusTone }> = {
  not_started: { label: 'Not started', tone: 'neutral' },
  started: { label: 'Started', tone: 'active' },
  restarting: { label: 'Restarting', tone: 'active' },
  retrying: { label: 'Retrying', tone: 'active' },
  failed: { label: 'Failed', tone: 'failed' },
  healthy: { label: 'Healthy', tone: 'healthy' },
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
    <li className="flex items-center gap-3 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h3 className="text-[15px]">{info.name}</h3>
        <p className="text-muted-foreground text-xs">{info.description}</p>
        {info.message && (
          <p className="text-destructive text-xs break-words whitespace-pre-wrap">
            Error: {info.message}
          </p>
        )}
        {run.isError && (
          <p role="alert" className="text-destructive text-xs">
            Could not start: {run.error.message}
          </p>
        )}
        {!Number.isNaN(updatedAt) && timeZone !== undefined && (
          <p className="text-muted-foreground text-xs tabular-nums">
            {formatDateTime(Math.floor(updatedAt / 1000), timeZone)}
          </p>
        )}
      </div>
      <StatusChip {...STATUS_CHIP[info.status]} />
      {runnable && (
        <Button
          variant="secondary"
          size="icon"
          className="rounded-xl bg-white/10"
          aria-label={`Run ${info.name}`}
          disabled={run.isPending || info.status === 'started'}
          onClick={() => {
            run.mutate(runnable);
          }}
        >
          <Play aria-hidden />
        </Button>
      )}
    </li>
  );
}

export function JobList({ refreshMs }: { refreshMs: number }) {
  const trpc = useTRPC();
  const services = useQuery({ ...trpc.services.get.queryOptions(), refetchInterval: refreshMs });
  const settings = useQuery(trpc.settings.get.queryOptions());

  return (
    <SettingsGroup title="Biometrics jobs">
      {services.isPending && <Skeleton className="my-4 h-40" />}
      {services.isError && (
        <p role="alert" className="text-destructive py-4 text-sm">
          Could not load jobs: {services.error.message}
        </p>
      )}
      {services.data && (
        <ul aria-label="Biometrics jobs" className="flex flex-col divide-y divide-white/8">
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
    </SettingsGroup>
  );
}
