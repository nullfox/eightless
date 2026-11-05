// How the Pod has held up since it last booted, from the system samples (every 10 minutes). Shown
// to judge whether the daily reboot is needed: memory now against just after boot, and failures.
import type { SystemSample } from '@free-sleep/shared';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTime, formatDuration } from '@/lib/time';
import { useTRPC } from '@/lib/trpc';

const REFRESH_MS = 60_000;
const DAY_SECONDS = 24 * 60 * 60;

/** "3d 4h" for a day or more, else "7h 30m". */
function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / DAY_SECONDS);
  if (days === 0) return formatDuration(seconds);
  return `${String(days)}d ${String(Math.floor((seconds % DAY_SECONDS) / 3600))}h`;
}

const megabytes = (bytes: number) => `${Math.round(bytes / 1_000_000).toLocaleString()} MB`;
const gigabytes = (bytes: number) => `${(bytes / 1_000_000_000).toFixed(1)} GB`;

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b py-2.5">
      <dt className="text-sm">{label}</dt>
      <dd className="text-right text-sm tabular-nums">{children}</dd>
    </div>
  );
}

function Readings({
  first,
  latest,
  timeZone,
}: {
  first: SystemSample;
  latest: SystemSample;
  timeZone: string | undefined;
}) {
  return (
    <>
      <dl className="border-t">
        <Row label="Up for">{formatUptime(latest.uptimeSeconds)}</Row>
        <Row label="Free memory">
          {megabytes(latest.memAvailableBytes)}{' '}
          <span className="text-muted-foreground">
            (after boot {megabytes(first.memAvailableBytes)})
          </span>
        </Row>
        <Row label="Server memory">
          {megabytes(latest.serverRssBytes)}{' '}
          <span className="text-muted-foreground">
            (after boot {megabytes(first.serverRssBytes)})
          </span>
        </Row>
        <Row label="Franken reconnects">{latest.frankenReconnects}</Row>
        <Row label="Failed status reads">{latest.statusReadFailures}</Row>
        <Row label="Free disk">{gigabytes(latest.diskFreeBytes)}</Row>
      </dl>
      <p className="text-muted-foreground text-xs">
        Reconnects and failed reads count since the server started.
        {timeZone !== undefined && ` Last sample ${formatDateTime(latest.at, timeZone)}.`}
      </p>
    </>
  );
}

export function SinceBoot({ timeZone }: { timeZone: string | undefined }) {
  const trpc = useTRPC();
  const boot = useQuery({
    ...trpc.system.currentBoot.queryOptions(),
    refetchInterval: REFRESH_MS,
  });

  return (
    <section aria-labelledby="since-boot-heading" className="flex flex-col gap-2">
      <h2 id="since-boot-heading" className="text-lg font-semibold">
        Since boot
      </h2>
      {boot.isPending && <Skeleton className="h-40" />}
      {boot.isError && (
        <p role="alert" className="text-destructive text-sm">
          Could not load the system samples: {boot.error.message}
        </p>
      )}
      {boot.data === null && <p className="text-muted-foreground text-sm">No samples yet.</p>}
      {boot.data && (
        <Readings first={boot.data.first} latest={boot.data.latest} timeZone={timeZone} />
      )}
    </section>
  );
}
