import { GITHUB_REPO, type VitalsRecord } from '@free-sleep/shared';
import { Info, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatTime } from '@/lib/time';

export type VitalsMetric = 'heartRate' | 'breathingRate' | 'hrv';

const METRICS: Record<VitalsMetric, { title: string; unit: string; banner: ReactNode }> = {
  heartRate: {
    title: 'Heart rate',
    unit: 'bpm',
    banner: (
      <Alert>
        <Info aria-hidden />
        <AlertDescription>
          <p>
            Heart rate data has been validated with six participants, and accuracy may be limited.
            You can help improve future accuracy by contributing your own data for validation or by
            experimenting and improving the algorithm yourself. See the{' '}
            <a
              className="underline underline-offset-4"
              href={`https://github.com/${GITHUB_REPO}?tab=readme-ov-file#biometrics-`}
            >
              documentation
            </a>{' '}
            for details on current measurement accuracy.
          </p>
        </AlertDescription>
      </Alert>
    ),
  },
  breathingRate: {
    title: 'Breathing rate',
    unit: '/min',
    banner: (
      <Alert>
        <TriangleAlert aria-hidden />
        <AlertDescription>Breath rate accuracy has not been verified.</AlertDescription>
      </Alert>
    ),
  },
  hrv: {
    title: 'HRV',
    unit: 'ms',
    banner: (
      <Alert>
        <TriangleAlert aria-hidden />
        <AlertDescription>HRV accuracy has not been verified.</AlertDescription>
      </Alert>
    ),
  },
};

/** Python writes 0 for HRV and breathing rate it could not compute; that is a gap, not a value. */
function valueOf(record: VitalsRecord, metric: VitalsMetric): number | null {
  const value = record[metric];
  return metric !== 'heartRate' && value === 0 ? null : value;
}

export function VitalsChart({
  records,
  metric,
  timeZone,
}: {
  records: readonly VitalsRecord[];
  metric: VitalsMetric;
  timeZone: string;
}) {
  const { title, unit, banner } = METRICS[metric];
  const points = records.map((record) => ({
    time: record.timestamp,
    value: valueOf(record, metric),
  }));
  const hasData = points.some((point) => point.value !== null);

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="text-base font-semibold">
            {title} <span className="text-muted-foreground text-sm font-normal">({unit})</span>
          </h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {hasData ? (
          <ResponsiveContainer
            width="100%"
            height={220}
            initialDimension={{ width: 320, height: 220 }}
          >
            <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="time"
                type="number"
                scale="time"
                domain={['dataMin', 'dataMax']}
                tickFormatter={(time: number) => formatTime(time, timeZone)}
                stroke="var(--muted-foreground)"
                tickLine={false}
                fontSize={12}
                minTickGap={24}
              />
              <YAxis
                width={36}
                domain={['auto', 'auto']}
                stroke="var(--muted-foreground)"
                tickLine={false}
                axisLine={false}
                fontSize={12}
              />
              <Tooltip
                labelFormatter={(time) =>
                  typeof time === 'number' ? formatTime(time, timeZone) : ''
                }
                formatter={(value) => [`${String(value)} ${unit}`, title]}
                contentStyle={{
                  background: 'var(--popover)',
                  border: '1px solid var(--border)',
                  color: 'var(--popover-foreground)',
                }}
              />
              <Line
                dataKey="value"
                type="monotone"
                stroke="var(--primary)"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <p className="text-muted-foreground text-sm">
            No {title.toLowerCase()} data for this night.
          </p>
        )}
        {banner}
      </CardContent>
    </Card>
  );
}
