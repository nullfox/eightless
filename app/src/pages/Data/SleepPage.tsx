import type { SleepRecord } from '@free-sleep/shared';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { useTRPC } from '@/lib/trpc';
import { formatDate } from '@/lib/time';
import { useSelectedSide } from '@/state/useSelectedSide';
import { MovementChart } from './MovementChart.tsx';
import { SleepRecordCard } from './SleepRecordCard.tsx';
import { SleepWeekChart } from './SleepWeekChart.tsx';
import { VitalsChart } from './VitalsChart.tsx';
import { VitalsSummaryCard } from './VitalsSummaryCard.tsx';

const DAY = 24 * 3600;

/** As the old page: the past 7 days plus 2 ahead, moved a week at a time. */
function weekRange(now: number, weeksBack: number) {
  return { from: now - 7 * DAY - weeksBack * 7 * DAY, to: now + 2 * DAY - weeksBack * 7 * DAY };
}

function NightDetails({ record, timeZone }: { record: SleepRecord; timeZone: string }) {
  const trpc = useTRPC();
  const range = { side: record.side, from: record.enteredBedAt, to: record.leftBedAt };
  const vitals = useQuery(trpc.metrics.vitals.list.queryOptions(range));
  const movement = useQuery(trpc.metrics.movement.list.queryOptions(range));

  return (
    <div className="flex flex-col gap-4">
      <SleepRecordCard record={record} timeZone={timeZone} />
      <VitalsSummaryCard range={range} />
      {vitals.isError && (
        <p role="alert" className="text-destructive text-sm">
          Could not load vitals: {vitals.error.message}
        </p>
      )}
      {vitals.data && (
        <ErrorBoundary label="Heart rate chart">
          <VitalsChart records={vitals.data} metric="heartRate" timeZone={timeZone} />
        </ErrorBoundary>
      )}
      {movement.isError && (
        <p role="alert" className="text-destructive text-sm">
          Could not load movement: {movement.error.message}
        </p>
      )}
      {movement.data && (
        <ErrorBoundary label="Movement chart">
          <MovementChart records={movement.data} timeZone={timeZone} />
        </ErrorBoundary>
      )}
      {vitals.data && (
        <>
          <ErrorBoundary label="Breathing rate chart">
            <VitalsChart records={vitals.data} metric="breathingRate" timeZone={timeZone} />
          </ErrorBoundary>
          <ErrorBoundary label="HRV chart">
            <VitalsChart records={vitals.data} metric="hrv" timeZone={timeZone} />
          </ErrorBoundary>
        </>
      )}
    </div>
  );
}

export function SleepPage({ timeZone }: { timeZone: string }) {
  const trpc = useTRPC();
  const { side } = useSelectedSide();
  // Fixed at mount so the query key (and the range shown) does not change on every render.
  const [now] = useState(() => Math.floor(Date.now() / 1000));
  const [weeksBack, setWeeksBack] = useState(0);
  const [chosenId, setChosenId] = useState<number | undefined>(undefined);
  const range = weekRange(now, weeksBack);
  const sleep = useQuery(trpc.metrics.sleep.list.queryOptions({ side, ...range }));

  const results = sleep.data ?? [];
  const valid = results.flatMap((result) => (result.status === 'valid' ? [result.record] : []));
  const invalid = results.flatMap((result) => (result.status === 'invalid' ? [result] : []));
  // The chosen night if it is still listed, otherwise the latest (as the old page defaulted).
  const selected = valid.find((record) => record.id === chosenId) ?? valid.at(-1);

  const moveWeek = (weeks: number) => {
    setWeeksBack(weeksBack + weeks);
    setChosenId(undefined);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label="Previous week"
          onClick={() => {
            moveWeek(1);
          }}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <p className="text-sm tabular-nums">
          {formatDate(range.from, timeZone)} – {formatDate(range.to, timeZone)}
        </p>
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label="Next week"
          disabled={weeksBack === 0}
          onClick={() => {
            moveWeek(-1);
          }}
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>

      {sleep.isPending && <Skeleton className="h-64" />}
      {sleep.isError && (
        <Alert variant="destructive">
          <AlertTitle>Sleep records could not be loaded</AlertTitle>
          <AlertDescription>{sleep.error.message}</AlertDescription>
        </Alert>
      )}
      {sleep.data?.length === 0 && (
        <Alert>
          <AlertDescription>No data available for the selected time range.</AlertDescription>
        </Alert>
      )}
      {invalid.length > 0 && (
        <Alert variant="destructive">
          <AlertTitle>Some sleep records could not be read</AlertTitle>
          <AlertDescription>
            <ul aria-label="Unreadable sleep records">
              {invalid.map((result) => (
                <li key={result.id}>
                  Record {result.id}: {result.reason}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
      {valid.length > 0 && (
        <SleepWeekChart
          records={valid}
          selectedId={selected?.id}
          timeZone={timeZone}
          onSelect={setChosenId}
        />
      )}
      {selected && <NightDetails record={selected} timeZone={timeZone} />}
    </div>
  );
}
