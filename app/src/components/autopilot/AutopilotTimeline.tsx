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
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useTRPC } from '@/lib/trpc';
import { formatTime } from '@/lib/time';

/** Data page: tonight's schedule baseline, the three offsets and the applied target (P8-9). */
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
    <Card>
      <CardHeader>
        <CardTitle>Autopilot tonight</CardTitle>
      </CardHeader>
      <CardContent className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ left: -16, right: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis
              dataKey="time"
              type="number"
              domain={['dataMin', 'dataMax']}
              tickFormatter={(value: number) => formatTime(value, timeZone)}
              stroke="var(--muted-foreground)"
            />
            <YAxis
              yAxisId="temperature"
              stroke="var(--muted-foreground)"
              domain={['dataMin - 2', 'dataMax + 2']}
            />
            <YAxis
              yAxisId="offset"
              orientation="right"
              stroke="var(--muted-foreground)"
              domain={[-5, 5]}
              hide
            />
            <Tooltip
              labelFormatter={(label) =>
                typeof label === 'number' ? formatTime(label, timeZone) : label
              }
              contentStyle={{ background: 'var(--popover)', border: '1px solid var(--border)' }}
            />
            <Legend />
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
      </CardContent>
    </Card>
  );
}
