import type { MovementRecord } from '@free-sleep/shared';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatTime } from '@/lib/time';
import { MOVEMENT_LEVELS, movementLevels } from './movementLevels.ts';

const levelLabel = (level: number) =>
  MOVEMENT_LEVELS.find((entry) => entry.level === level)?.label ?? '';

export function MovementChart({
  records,
  timeZone,
}: {
  records: readonly MovementRecord[];
  timeZone: string;
}) {
  const points = movementLevels(records);

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="text-base font-semibold">Movement level</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {points.length > 0 ? (
          <ResponsiveContainer
            width="100%"
            height={200}
            initialDimension={{ width: 320, height: 200 }}
          >
            <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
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
                width={64}
                domain={[0, 3]}
                ticks={[1, 2, 3]}
                tickFormatter={levelLabel}
                stroke="var(--muted-foreground)"
                tickLine={false}
                axisLine={false}
                fontSize={12}
              />
              <Area
                dataKey="level"
                type="stepAfter"
                stroke="var(--primary)"
                fill="var(--primary)"
                fillOpacity={0.3}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <p className="text-muted-foreground text-sm">No movement data for this night.</p>
        )}
        <div className="text-muted-foreground text-sm">
          <p>
            The highest movement in each minute, grouped into three levels. This is a movement
            level, not a sleep stage.
          </p>
          <ul aria-label="Movement levels" className="mt-1 flex flex-wrap gap-x-4">
            {MOVEMENT_LEVELS.map(({ level, label, range }) => (
              <li key={level}>
                <span className="text-foreground font-medium">{label}</span> {range}
              </li>
            ))}
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}
