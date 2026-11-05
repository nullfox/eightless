// One column per night showing when the sleeper was in bed (present intervals, clipped to the
// record's window) on a shared evening-to-morning hour scale. Each night is a button that
// selects that record; the selected one is drawn brighter.
import type { SleepRecord } from '@free-sleep/shared';
import { cn } from '@/lib/utils';
import { formatTime } from '@/lib/time';
import { hourOfDay, nightWeekday } from './podClock.ts';

/** Hours before 6 PM belong to the next morning, so a night reads top to bottom. */
const EVENING_START_HOUR = 18;
const shiftHour = (hour: number) => (hour < EVENING_START_HOUR ? hour + 24 : hour);

const hourLabel = new Intl.DateTimeFormat(undefined, { hour: 'numeric', timeZone: 'UTC' });
const formatHour = (shiftedHour: number) =>
  hourLabel.format(Date.UTC(2000, 0, 1, Math.round(shiftedHour) % 24));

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
  const tickStep = span > 8 ? 2 : 1;
  const ticks = Array.from(
    { length: Math.floor(span / tickStep) + 1 },
    (_, index) => scaleStart + index * tickStep,
  );
  const percent = (hour: number) => `${String(((hour - scaleStart) / span) * 100)}%`;

  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="sr-only">Time in bed per night. Choose a night to see it.</figcaption>
      <div className="flex gap-2">
        <div aria-hidden className="text-muted-foreground relative h-56 w-12 shrink-0 text-xs">
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute right-0 -translate-y-1/2"
              style={{ top: percent(tick) }}
            >
              {formatHour(tick)}
            </span>
          ))}
        </div>
        <div className="flex flex-1 gap-1">
          {nights.map(({ record, bars }) => {
            const selected = record.id === selectedId;
            return (
              <button
                key={record.id}
                type="button"
                aria-pressed={selected}
                aria-label={`${nightWeekday(record.enteredBedAt, timeZone, 'long')} night, ${formatTime(record.enteredBedAt, timeZone)} to ${formatTime(record.leftBedAt, timeZone)}`}
                onClick={() => {
                  onSelect(record.id);
                }}
                className={cn(
                  'focus-visible:ring-ring/50 flex min-w-11 flex-1 flex-col items-center gap-2 rounded-lg outline-none focus-visible:ring-3',
                  selected && 'bg-muted',
                )}
              >
                <span className="relative h-56 w-3">
                  {bars.map((bar) => (
                    <span
                      key={bar.top}
                      className={cn(
                        'absolute inset-x-0 rounded-sm',
                        selected ? 'bg-foreground' : 'bg-muted-foreground/40',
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
                    'pb-1 text-xs uppercase',
                    selected ? 'text-foreground font-semibold' : 'text-muted-foreground',
                  )}
                >
                  {nightWeekday(record.enteredBedAt, timeZone, 'short')}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </figure>
  );
}
