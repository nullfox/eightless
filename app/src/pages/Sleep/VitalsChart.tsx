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
import { Card } from '@/components/ui/card';
import { formatTime } from '@/lib/time';
import { AXIS_STYLE, GRID_STROKE, TOOLTIP_STYLE } from './chartStyle.ts';

export type VitalsMetric = 'heartRate' | 'breathingRate' | 'hrv';

/** An accuracy note under a chart: quiet text with an icon, not an alert. */
function ChartNote({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="text-muted-foreground flex gap-2 text-xs leading-relaxed [&>svg]:mt-0.5 [&>svg]:size-3.5 [&>svg]:shrink-0">
      {icon}
      <div>{children}</div>
    </div>
  );
}

const METRICS: Record<
  VitalsMetric,
  { title: string; unit: string; color: string; banner: ReactNode }
> = {
  heartRate: {
    title: 'Heart rate',
    unit: 'bpm',
    // The design's heart-rate red.
    color: '#ff8a8a',
    banner: (
      <ChartNote icon={<Info aria-hidden />}>
        <p>
          Heart rate data has been validated with six participants, and accuracy may be limited. You
          can help improve future accuracy by contributing your own data for validation or by
          experimenting and improving the algorithm yourself. See the{' '}
          <a
            className="underline underline-offset-4"
            href={`https://github.com/${GITHUB_REPO}?tab=readme-ov-file#biometrics-`}
          >
            documentation
          </a>{' '}
          for details on current measurement accuracy.
        </p>
      </ChartNote>
    ),
  },
  breathingRate: {
    title: 'Breathing rate',
    unit: '/min',
    color: 'var(--chart-3)',
    banner: (
      <ChartNote icon={<TriangleAlert aria-hidden />}>
        Breath rate accuracy has not been verified.
      </ChartNote>
    ),
  },
  hrv: {
    title: 'HRV',
    unit: 'ms',
    color: 'var(--chart-1)',
    banner: (
      <ChartNote icon={<TriangleAlert aria-hidden />}>
        HRV accuracy has not been verified.
      </ChartNote>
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
  const { title, unit, color, banner } = METRICS[metric];
  const points = records.map((record) => ({
    time: record.timestamp,
    value: valueOf(record, metric),
  }));
  const hasData = points.some((point) => point.value !== null);

  return (
    <Card className="gap-2.5 p-4.5">
      <h2 className="text-[15px] font-semibold">
        {title} <span className="text-muted-foreground text-xs font-normal">({unit})</span>
      </h2>
      {hasData ? (
        <ResponsiveContainer
          width="100%"
          height={160}
          initialDimension={{ width: 320, height: 160 }}
        >
          <LineChart data={points} margin={{ top: 8, right: 28, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={GRID_STROKE} />
            <XAxis
              dataKey="time"
              type="number"
              scale="time"
              domain={['dataMin', 'dataMax']}
              tickFormatter={(time: number) => formatTime(time, timeZone)}
              minTickGap={24}
              {...AXIS_STYLE}
            />
            <YAxis width={32} domain={['auto', 'auto']} {...AXIS_STYLE} />
            <Tooltip
              labelFormatter={(time) =>
                typeof time === 'number' ? formatTime(time, timeZone) : ''
              }
              formatter={(value) => [`${String(value)} ${unit}`, title]}
              contentStyle={TOOLTIP_STYLE}
            />
            <Line
              dataKey="value"
              type="monotone"
              stroke={color}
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
    </Card>
  );
}
