import type { Side, TemperatureFormat } from '@free-sleep/shared';
import { useQuery } from '@tanstack/react-query';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card } from '@/components/ui/card';
import { useTRPC } from '@/lib/trpc';
import { formatTime } from '@/lib/time';

/** Quiet mono axes, as the Sleep page's other charts. */
const AXIS_STYLE = {
  stroke: 'var(--muted-foreground)',
  tickLine: false,
  axisLine: false,
  fontSize: 11,
  fontFamily: 'var(--font-mono)',
} as const;

/** Sleep page: tonight's schedule baseline, the three offsets and the applied target. */
export function AutopilotTimeline({
  side,
  timeZone,
}: {
  side: Side;
  timeZone: string;
  temperatureFormat: TemperatureFormat;
}) {
  const trpc = useTRPC();
  const tonight = useQuery(trpc.autopilot.tonight.queryOptions({ side }));
  const rows = (tonight.data?.decisions ?? []).filter(
    (row) => row.kind !== 'suspended' && row.baselineF !== null,
  );
  if (rows.length === 0) return null;
  const points = rows.map((row) => ({
    time: row.decidedAt,
    baseline: row.baselineF,
    target: row.newTargetF ?? row.deviceTargetF,
    phase: row.phaseOffsetF,
    reactive: row.reactiveOffsetF,
    preWake: row.preWakeOffsetF,
  }));
  return (
    <Card className="gap-2.5 p-4.5">
      <h2 className="text-[15px] font-semibold">
        {rows.at(-1)?.dryRun === true
          ? 'Autopilot tonight (dry run, not sent)'
          : 'Autopilot tonight'}
      </h2>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 8, left: -16, right: 28 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="time"
              type="number"
              domain={['dataMin', 'dataMax']}
              tickFormatter={(value: number) => formatTime(value, timeZone)}
              minTickGap={24}
              {...AXIS_STYLE}
            />
            <YAxis yAxisId="temperature" domain={['dataMin - 2', 'dataMax + 2']} {...AXIS_STYLE} />
            <YAxis yAxisId="offset" orientation="right" domain={[-5, 5]} hide />
            <Tooltip
              labelFormatter={(label) =>
                typeof label === 'number' ? formatTime(label, timeZone) : label
              }
              contentStyle={{
                background: 'var(--popover)',
                border: 'none',
                borderRadius: 12,
                color: 'var(--popover-foreground)',
              }}
            />
            <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
            <Line
              yAxisId="temperature"
              type="stepAfter"
              dataKey="baseline"
              name="Schedule (°F)"
              stroke="var(--muted-foreground)"
              dot={false}
            />
            <Line
              yAxisId="temperature"
              type="stepAfter"
              dataKey="target"
              name="Target (°F)"
              stroke="var(--chart-1)"
              dot={false}
              strokeWidth={2}
            />
            <Line
              yAxisId="offset"
              type="stepAfter"
              dataKey="phase"
              name="Night curve"
              stroke="var(--chart-2)"
              dot={false}
            />
            <Line
              yAxisId="offset"
              type="stepAfter"
              dataKey="reactive"
              name="Restless"
              stroke="var(--chart-3)"
              dot={false}
            />
            <Line
              yAxisId="offset"
              type="stepAfter"
              dataKey="preWake"
              name="Pre-wake"
              stroke="var(--chart-4)"
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
