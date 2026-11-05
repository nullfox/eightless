import type { MovementRecord } from '@free-sleep/shared';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { Card } from '@/components/ui/card';
import { formatTime } from '@/lib/time';
import { AXIS_STYLE, GRID_STROKE } from './chartStyle.ts';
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
    <Card className="gap-2.5 p-4.5">
      <h2 className="text-[15px] font-semibold">Movement level</h2>
      {points.length > 0 ? (
        <ResponsiveContainer
          width="100%"
          height={140}
          initialDimension={{ width: 320, height: 140 }}
        >
          <AreaChart data={points} margin={{ top: 8, right: 28, bottom: 0, left: 0 }}>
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
            <YAxis
              width={56}
              domain={[0, 3]}
              ticks={[1, 2, 3]}
              tickFormatter={levelLabel}
              {...AXIS_STYLE}
            />
            <Area
              dataKey="level"
              type="stepAfter"
              stroke="rgb(255 255 255 / 0.7)"
              fill="#ffffff"
              fillOpacity={0.3}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      ) : (
        <p className="text-muted-foreground text-sm">No movement data for this night.</p>
      )}
      <div className="text-muted-foreground text-xs leading-relaxed">
        <p>
          The highest movement in each minute, grouped into three levels. This is a movement level,
          not a sleep stage.
        </p>
        <ul aria-label="Movement levels" className="mt-1 flex flex-wrap gap-x-4">
          {MOVEMENT_LEVELS.map(({ level, label, range }) => (
            <li key={level}>
              <span className="text-foreground font-medium">{label}</span> {range}
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
