import type { SleepRecord } from '@free-sleep/shared';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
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

/** The selected night's vitals tiles and charts (the right-hand column on wide screens). */
function NightVitals({ record, timeZone }: { record: SleepRecord; timeZone: string }) {
  const trpc = useTRPC();
  const range = { side: record.side, from: record.enteredBedAt, to: record.leftBedAt };
  const vitals = useQuery(trpc.metrics.vitals.list.queryOptions(range));
  const movement = useQuery(trpc.metrics.movement.list.queryOptions(range));

  return (
    <div className="flex min-w-0 flex-col gap-3.5">
      <VitalsSummaryCard range={range} />
      {vitals.isError && (
        <p role="alert" className="text-destructive text-sm">
          Could not load vitals: {vitals.error.message}
        </p>
      )}
      {vitals.data && (
        <>
          <ErrorBoundary label="Heart rate chart">
            <VitalsChart records={vitals.data} metric="heartRate" timeZone={timeZone} />
          </ErrorBoundary>
          <ErrorBoundary label="HRV chart">
            <VitalsChart records={vitals.data} metric="hrv" timeZone={timeZone} />
          </ErrorBoundary>
          <ErrorBoundary label="Breathing rate chart">
            <VitalsChart records={vitals.data} metric="breathingRate" timeZone={timeZone} />
          </ErrorBoundary>
        </>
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
    </div>
  );
}

/** The week card, the selected night and its vitals, for the selected side. */
export function SleepWeek({ timeZone }: { timeZone: string }) {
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
    <>
      <div className="grid items-start gap-4.5 min-[900px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-3.5">
          <Card className="gap-3.5 px-4.5 pt-3.5 pb-4.5">
            <div className="flex items-center justify-between gap-2">
              <Button
                variant="ghost"
                size="icon"
                className="rounded-xl"
                aria-label="Previous week"
                onClick={() => {
                  moveWeek(1);
                }}
              >
                <ChevronLeft aria-hidden />
              </Button>
              <p className="text-sm font-semibold tabular-nums">
                {formatDate(range.from, timeZone)} – {formatDate(range.to, timeZone)}
              </p>
              <Button
                variant="ghost"
                size="icon"
                className="rounded-xl"
                aria-label="Next week"
                disabled={weeksBack === 0}
                onClick={() => {
                  moveWeek(-1);
                }}
              >
                <ChevronRight aria-hidden />
              </Button>
            </div>
            {sleep.isPending && <Skeleton className="h-50 rounded-[14px]" />}
            {sleep.isError && (
              <Alert variant="destructive">
                <AlertTitle>Sleep records could not be loaded</AlertTitle>
                <AlertDescription>{sleep.error.message}</AlertDescription>
              </Alert>
            )}
            {sleep.data?.length === 0 && (
              <p className="text-muted-foreground py-8 text-center text-sm">
                No data available for the selected time range.
              </p>
            )}
            {valid.length > 0 && (
              <SleepWeekChart
                records={valid}
                selectedId={selected?.id}
                timeZone={timeZone}
                onSelect={setChosenId}
              />
            )}
          </Card>
          {selected && <SleepRecordCard record={selected} timeZone={timeZone} />}
        </div>
        {selected && <NightVitals record={selected} timeZone={timeZone} />}
      </div>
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
    </>
  );
}
