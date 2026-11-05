import type { DailySchedule, TemperatureFormat } from '@free-sleep/shared';
import { formatTemperature, temperatureColor } from '@/lib/temperature';
import { formatClockTime } from '@/lib/time';
import { nightBlocks } from './scheduleRules.ts';

/** A block narrower than this share of the night has no room for its labels. */
const LABEL_MIN_PERCENT = 15;

/**
 * The night as coloured blocks from power-on to power-off, one per target temperature, each as
 * wide as its share of the night. Screen readers get the same as one sentence.
 */
export function NightStrip({
  schedule,
  format,
}: {
  schedule: DailySchedule;
  format: TemperatureFormat;
}) {
  const blocks = nightBlocks(schedule);
  if (blocks.length === 0) return null;
  const on = formatClockTime(schedule.power.on);
  const off = formatClockTime(schedule.power.off);
  const summary = `${blocks
    .map(
      (block) =>
        `${formatTemperature(block.temperatureF, format)} from ${formatClockTime(block.time)}`,
    )
    .join(', ')}, until ${off}.`;

  return (
    <div className="flex flex-col gap-2">
      <div
        role="img"
        aria-label={summary}
        className="flex h-14 gap-0.5 overflow-hidden rounded-[14px]"
      >
        {blocks.map((block) => {
          const fits = block.percent >= LABEL_MIN_PERCENT;
          return (
            <div
              key={block.time}
              className="flex min-w-0 basis-0 flex-col justify-center overflow-hidden pl-2 whitespace-nowrap text-white"
              style={{
                flexGrow: block.minutes,
                background: temperatureColor(block.temperatureF, 0.52, 0.9),
              }}
            >
              {fits && (
                <>
                  {/* 78°F → 78°: the blocks are narrow. */}
                  <span className="text-sm font-semibold">
                    {formatTemperature(block.temperatureF, format).slice(0, -1)}
                  </span>
                  <span className="text-[11px]">{formatClockTime(block.time)}</span>
                </>
              )}
            </div>
          );
        })}
      </div>
      <div aria-hidden className="text-muted-foreground flex justify-between font-mono text-[11px]">
        <span>{on}</span>
        <span>{off}</span>
      </div>
    </div>
  );
}
