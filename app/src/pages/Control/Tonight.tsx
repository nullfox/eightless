import type { Side, SideStatus, TemperatureFormat } from '@free-sleep/shared';
import { ChevronRight, Clock } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import { FOCUS_RING } from '@/components/ui/focus';
import { temperatureColor } from '@/lib/temperature';
import { formatDateTime, formatTime } from '@/lib/time';
import { cn } from '@/lib/utils';
import { nextPowerEvent, tonightPlan, type UpcomingEvent } from './tonightPlan.ts';
import { DAY_SECONDS, useUpcomingEvents } from './useUpcomingEvents.ts';
import { formatDegrees } from './wording.ts';

type Props = { side: Side; status: SideStatus; timeZone: string; format: TemperatureFormat };

/** A segment narrower than this share of the night has no room for its label. */
const LABEL_MIN_SHARE = 0.15;

/**
 * One line from the planner: "Off at 7:00 AM · 62° at 2:00 AM" while on, "On at 10:00 PM at 78°"
 * while off; a date replaces "at" when the event is more than a day away.
 */
function tonightLine(
  events: readonly UpcomingEvent[],
  now: number,
  { side, status, timeZone, format }: Props,
) {
  const { power, change } = nextPowerEvent(events, side, status.isOn);
  if (power === undefined) return 'Nothing scheduled';
  const when =
    power.at - now < DAY_SECONDS
      ? `at ${formatTime(power.at, timeZone)}`
      : formatDateTime(power.at, timeZone);
  if (power.kind === 'power-on')
    return `On ${when} at ${formatDegrees(power.temperatureF, format)}`;
  const next =
    change === undefined
      ? ''
      : ` · ${formatDegrees(change.temperatureF, format)} at ${formatTime(change.at, timeZone)}`;
  return `Off ${when}${next}`;
}

/** Phones: the next scheduled change as a strip that opens the Schedule page. */
export function TonightStrip(props: Props) {
  const upcoming = useUpcomingEvents();
  if (!upcoming.data) return null;
  return (
    <Link
      to="/schedules"
      className={cn(
        'mt-7 flex min-h-12 items-center gap-3 rounded-[18px] bg-black/18 px-4 py-3.5',
        FOCUS_RING,
      )}
    >
      <Clock aria-hidden className="size-5 shrink-0" />
      <span className="flex-1 text-sm font-medium">
        {tonightLine(upcoming.data, upcoming.dataUpdatedAt / 1000, props)}
      </span>
      <ChevronRight aria-hidden className="size-5 shrink-0 opacity-70" />
    </Link>
  );
}

/** Wide screens: tonight as a bar of temperature segments, and a way to the Schedule page. */
export function TonightCard({ side, status, timeZone, format }: Props) {
  const headingId = useId();
  const upcoming = useUpcomingEvents();
  const plan = upcoming.data
    ? tonightPlan(upcoming.data, side, upcoming.dataUpdatedAt / 1000, status)
    : undefined;
  const length = plan === undefined ? 0 : plan.end - plan.start;
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-4 rounded-[24px] bg-black/20 p-5.5"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id={headingId} className="text-[17px] font-semibold">
          Tonight
        </h2>
        <span className="text-[13px] text-white/80">
          {plan === undefined
            ? 'Nothing scheduled'
            : `${status.isOn ? 'Now' : formatTime(plan.start, timeZone)} – ${formatTime(plan.end, timeZone)}`}
        </span>
      </div>
      {plan !== undefined && (
        <div className="flex h-12 gap-0.5 overflow-hidden rounded-[14px]">
          {plan.segments.map((segment) => {
            const share = (segment.to - segment.from) / length;
            return (
              <div
                key={segment.from}
                className="flex items-center overflow-hidden pl-2.5 text-[13px] font-semibold whitespace-nowrap"
                style={{
                  flexGrow: share,
                  flexBasis: 0,
                  backgroundColor: temperatureColor(segment.temperatureF, 0.52, 0.9),
                }}
              >
                {share >= LABEL_MIN_SHARE && formatDegrees(segment.temperatureF, format)}
              </div>
            );
          })}
        </div>
      )}
      <Link
        to="/schedules"
        className={cn(
          'flex min-h-11 items-center self-start rounded-full bg-white/14 px-4.5 text-sm font-semibold',
          FOCUS_RING,
        )}
      >
        Edit schedule
      </Link>
    </section>
  );
}
