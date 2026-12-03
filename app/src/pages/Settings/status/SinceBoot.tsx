// How the Pod has held up since it last booted, from the system samples (every 10 minutes). Shown
// to judge whether the daily reboot is needed: memory now against just after boot, and failures.
import type { SystemSample } from '@free-sleep/shared';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTime, formatDuration } from '@/lib/time';
import { useTRPC } from '@/lib/trpc';
import { SettingsGroup } from '../SettingsLayout.tsx';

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

/** Under an hour between samples, a day's rate would mostly reflect start-up writes. */
const MIN_RATE_SPAN_SECONDS = 60 * 60;

/** Bytes written to flash per day between the boot's first and latest samples, or null. */
function flashWritesPerDay(first: SystemSample, latest: SystemSample): number | null {
  const span = latest.at - first.at;
  if (first.flashWrittenBytes === null || latest.flashWrittenBytes === null) return null;
  if (span < MIN_RATE_SPAN_SECONDS) return null;
  return ((latest.flashWrittenBytes - first.flashWrittenBytes) / span) * DAY_SECONDS;
}

/** The eMMC's life_time level (1 is 0-10% used, 11 past its rated life) and spare-block state. */
function formatFlashWear(lifeUsed: number, preEol: number | null): string {
  const life =
    lifeUsed >= 11
      ? 'past rated life'
      : `${String((lifeUsed - 1) * 10)}-${String(lifeUsed * 10)}% used`;
  if (preEol === 2) return `${life}, spare blocks low`;
  if (preEol === 3) return `${life}, spare blocks nearly gone`;
  return life;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-3 py-2.5">
      <dt className="text-[15px]">{label}</dt>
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
  const writesPerDay = flashWritesPerDay(first, latest);
  return (
    <>
      <dl className="flex flex-col divide-y divide-white/8">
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
        {latest.flashWrittenBytes !== null && (
          <Row label="Flash writes">
            {writesPerDay === null ? 'measuring' : `${megabytes(writesPerDay)} a day`}{' '}
            <span className="text-muted-foreground">
              ({megabytes(latest.flashWrittenBytes)} since boot)
            </span>
          </Row>
        )}
        {latest.flashLifeUsed !== null && (
          <Row label="Flash wear">{formatFlashWear(latest.flashLifeUsed, latest.flashPreEol)}</Row>
        )}
      </dl>
      <p className="text-muted-foreground py-3.5 text-xs">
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
    <SettingsGroup title="Since boot">
      {boot.isPending && <Skeleton className="my-4 h-40" />}
      {boot.isError && (
        <p role="alert" className="text-destructive py-4 text-sm">
          Could not load the system samples: {boot.error.message}
        </p>
      )}
      {boot.data === null && <p className="text-muted-foreground py-4 text-sm">No samples yet.</p>}
      {boot.data && (
        <Readings first={boot.data.first} latest={boot.data.latest} timeZone={timeZone} />
      )}
    </SettingsGroup>
  );
}
