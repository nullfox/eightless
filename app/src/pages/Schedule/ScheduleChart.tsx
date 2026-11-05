import type { DailySchedule, TemperatureFormat } from '@free-sleep/shared';
import { TEMPERATURE_F } from '@free-sleep/shared';
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { formatTemperature } from '@/lib/temperature';
import { formatClockTime } from '@/lib/time';
import { minutesOf, nightPoints, timeOf } from './scheduleRules.ts';

const Y_TICKS = [55, 70, 82, 95, 110];

/** Step chart of the night's target temperature, power-on to power-off. */
export function ScheduleChart({
  schedule,
  format,
}: {
  schedule: DailySchedule;
  format: TemperatureFormat;
}) {
  const points = nightPoints(schedule);
  const end = points.at(-1)?.minute ?? 0;
  const clockAt = (minute: number) =>
    formatClockTime(timeOf(minutesOf(schedule.power.on) + minute));
  // About four ticks on whole hours after power-on.
  const tickHours = Math.max(1, Math.round(end / 60 / 4));
  const ticks = Array.from(
    { length: Math.floor(end / 60 / tickHours) + 1 },
    (_, index) => index * tickHours * 60,
  );
  const temperatures = points.map((point) => point.temperatureF);
  const summary = `Target from ${clockAt(0)} to ${clockAt(end)}, between ${formatTemperature(
    Math.min(...temperatures),
    format,
  )} and ${formatTemperature(Math.max(...temperatures), format)}.`;

  return (
    <div role="img" aria-label={summary} className="h-48 w-full">
      <AreaChart
        responsive
        accessibilityLayer={false}
        style={{ width: '100%', height: '100%' }}
        data={points}
        margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
      >
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis
          dataKey="minute"
          type="number"
          domain={[0, end]}
          ticks={ticks}
          tickFormatter={clockAt}
          stroke="var(--muted-foreground)"
          fontSize={12}
        />
        <YAxis
          domain={[TEMPERATURE_F.min, TEMPERATURE_F.max]}
          ticks={Y_TICKS}
          tickFormatter={(value: number) => formatTemperature(value, format)}
          stroke="var(--muted-foreground)"
          fontSize={12}
          width={44}
        />
        <Area
          type="stepAfter"
          dataKey="temperatureF"
          stroke="var(--chart-1)"
          fill="var(--chart-1)"
          fillOpacity={0.15}
          strokeWidth={2}
          isAnimationActive={false}
        />
      </AreaChart>
    </div>
  );
}
