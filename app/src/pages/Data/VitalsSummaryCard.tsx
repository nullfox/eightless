import type { MetricsRange, VitalsSummary } from '@free-sleep/shared';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useTRPC } from '@/lib/trpc';

const TILES: readonly { key: keyof VitalsSummary; title: string; unit: string }[] = [
  { key: 'avgHeartRate', title: 'Heart rate', unit: 'bpm' },
  { key: 'minHeartRate', title: 'Min HR', unit: 'bpm' },
  { key: 'maxHeartRate', title: 'Max HR', unit: 'bpm' },
  { key: 'avgHRV', title: 'HRV', unit: 'ms' },
  { key: 'avgBreathingRate', title: 'Breath rate', unit: '/min' },
];

export function VitalsSummaryCard({ range }: { range: MetricsRange }) {
  const trpc = useTRPC();
  const summary = useQuery(trpc.metrics.vitals.summary.queryOptions(range));

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="text-base font-semibold">Health metrics</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {summary.isPending && <Skeleton className="h-24" />}
        {summary.isError && (
          <p role="alert" className="text-destructive text-sm">
            Could not load the summary: {summary.error.message}
          </p>
        )}
        {summary.data && (
          <dl className="grid grid-cols-3 gap-4 text-center">
            {TILES.map(({ key, title, unit }) => {
              const value = summary.data[key];
              return (
                <div key={key} className="flex flex-col gap-1">
                  <dt className="text-muted-foreground text-sm">{title}</dt>
                  <dd className="font-semibold tabular-nums">
                    {value === null ? (
                      <>
                        <span aria-hidden>—</span>
                        <span className="sr-only">No data</span>
                      </>
                    ) : (
                      <>
                        {value} <span className="text-muted-foreground text-sm">{unit}</span>
                      </>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
      </CardContent>
    </Card>
  );
}
