import type { MetricsRange } from '@free-sleep/shared';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { useTRPC } from '@/lib/trpc';

/** A null value is "no data", shown as a dash (a real 0 is still shown). */
function Reading({ value, unit }: { value: number | null; unit: string }) {
  if (value === null) {
    return (
      <>
        <span aria-hidden>—</span>
        <span className="sr-only">No data</span>
      </>
    );
  }
  return (
    <>
      {value}
      <span className="text-muted-foreground text-xs font-medium"> {unit}</span>
    </>
  );
}

function Tile({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="bg-card flex min-w-0 flex-col gap-0.5 rounded-[18px] p-3.5">
      <dt className="text-muted-foreground text-xs">{title}</dt>
      {children}
    </div>
  );
}

const VALUE_CLASS = 'text-2xl font-semibold tracking-[-0.03em] tabular-nums';

/** The night's averages as three tiles: heart rate (with its range), HRV and breathing. */
export function VitalsSummaryCard({ range }: { range: MetricsRange }) {
  const trpc = useTRPC();
  const summary = useQuery(trpc.metrics.vitals.summary.queryOptions(range));

  if (summary.isPending) return <Skeleton className="h-23 rounded-[18px]" />;
  if (summary.isError) {
    return (
      <p role="alert" className="text-destructive text-sm">
        Could not load the summary: {summary.error.message}
      </p>
    );
  }
  const { avgHeartRate, minHeartRate, maxHeartRate, avgHRV, avgBreathingRate } = summary.data;
  return (
    <dl aria-label="Vitals" className="grid grid-cols-3 gap-2">
      <Tile title="Heart rate">
        <dd className={VALUE_CLASS}>
          <Reading value={avgHeartRate} unit="bpm" />
        </dd>
        {minHeartRate !== null && maxHeartRate !== null && (
          <dd className="text-muted-foreground text-[11px] tabular-nums">
            {minHeartRate}–{maxHeartRate} bpm
          </dd>
        )}
      </Tile>
      <Tile title="HRV">
        <dd className={VALUE_CLASS}>
          <Reading value={avgHRV} unit="ms" />
        </dd>
      </Tile>
      <Tile title="Breathing">
        <dd className={VALUE_CLASS}>
          <Reading value={avgBreathingRate} unit="/min" />
        </dd>
      </Tile>
    </dl>
  );
}
