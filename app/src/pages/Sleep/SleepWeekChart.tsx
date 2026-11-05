// One column per night showing when the sleeper was in bed (present intervals, clipped to the
// record's window) on a shared evening-to-morning hour scale, with the hours in bed above and the
// weekday below. Each night is a button that selects that record; the selected one is white.
import type { SleepRecord } from '@free-sleep/shared';
import { FOCUS_RING } from '@/components/ui/focus';
import { cn } from '@/lib/utils';
import { formatTime } from '@/lib/time';
import { hourOfDay, nightWeekday } from './podClock.ts';

/** Hours before 6 PM belong to the next morning, so a night reads top to bottom. */
const EVENING_START_HOUR = 18;
const shiftHour = (hour: number) => (hour < EVENING_START_HOUR ? hour + 24 : hour);

const hourLabel = new Intl.DateTimeFormat(undefined, { hour: 'numeric', timeZone: 'UTC' });
const formatHour = (shiftedHour: number) =>
  hourLabel.format(Date.UTC(2000, 0, 1, Math.round(shiftedHour) % 24));

/** "8.3h": the in-bed window in hours, one decimal (the design's bar label). */
const hoursInBed = (record: SleepRecord) =>
  `${((record.leftBedAt - record.enteredBedAt) / 3600).toFixed(1)}h`;

type Bar = { top: number; bottom: number };

function presentBars(record: SleepRecord, timeZone: string): Bar[] {
  return record.presentIntervals
    .map(([start, end]) => ({
      start: Math.max(start, record.enteredBedAt),
      end: Math.min(end, record.leftBedAt),
    }))
    .filter(({ start, end }) => end > start)
    .map(({ start, end }) => {
      const from = shiftHour(hourOfDay(start, timeZone));
      const to = shiftHour(hourOfDay(end, timeZone));
      // An interval across 6 PM wraps the scale; like the old chart, draw it between the two.
      return { top: Math.min(from, to), bottom: Math.max(from, to) };
    });
}

export function SleepWeekChart({
  records,
  selectedId,
  timeZone,
  onSelect,
}: {
  records: readonly SleepRecord[];
  selectedId: number | undefined;
  timeZone: string;
  onSelect: (id: number) => void;
}) {
  const nights = records.map((record) => ({ record, bars: presentBars(record, timeZone) }));
  const hours = nights.flatMap(({ bars }) => bars.flatMap((bar) => [bar.top, bar.bottom]));
  // As the old chart: an hour of headroom either side, or 6 PM to 6 PM with nothing to show.
  const scaleStart = hours.length ? Math.floor(Math.min(...hours)) - 1 : 18;
  const scaleEnd = hours.length ? Math.ceil(Math.max(...hours)) + 1 : 42;
  const span = scaleEnd - scaleStart;
  const percent = (hour: number) => `${String(((hour - scaleStart) / span) * 100)}%`;

  return (
    <figure className="flex flex-col">
      <figcaption className="sr-only">
        Time in bed per night, from {formatHour(scaleStart)} at the top to {formatHour(scaleEnd)} at
        the bottom. Choose a night to see it.
      </figcaption>
      {/* Each night stays a 44 px target; a long week scrolls rather than squeezing them. */}
      <div className="flex overflow-x-auto">
        {nights.map(({ record, bars }) => {
          const selected = record.id === selectedId;
          return (
            <button
              key={record.id}
              type="button"
              aria-pressed={selected}
              onClick={() => {
                onSelect(record.id);
              }}
              className={cn(
                'flex min-w-11 flex-1 flex-col items-stretch gap-2 rounded-xl px-1 py-1',
                FOCUS_RING,
              )}
            >
              <span
                aria-hidden
                className={cn(
                  'text-center text-[11px] font-semibold tabular-nums',
                  selected ? 'text-foreground' : 'text-muted-foreground',
                )}
              >
                {hoursInBed(record)}
              </span>
              <span className="relative h-37.5">
                {bars.map((bar) => (
                  <span
                    key={bar.top}
                    className={cn(
                      'absolute inset-x-0 min-h-1 rounded-[10px]',
                      selected ? 'bg-foreground' : 'bg-white/22',
                    )}
                    style={{
                      top: percent(bar.top),
                      height: `${String(((bar.bottom - bar.top) / span) * 100)}%`,
                    }}
                  />
                ))}
              </span>
              <span
                className={cn(
                  'text-center text-xs',
                  selected ? 'text-foreground font-semibold' : 'text-muted-foreground',
                )}
              >
                {/* The name starts with the visible weekday, so voice control can say it. */}
                {nightWeekday(record.enteredBedAt, timeZone, 'short')}{' '}
                <span className="sr-only">
                  {`night, ${formatTime(record.enteredBedAt, timeZone)} to ${formatTime(record.leftBedAt, timeZone)}`}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </figure>
  );
}
