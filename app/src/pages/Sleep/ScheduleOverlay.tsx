// Last night and tonight: when the schedule has the side on (coloured by temperature), when
// someone was in bed, and a line for each mismatch (bed on with nobody in it; still in bed after
// the schedule switched off). Last night is laid over today's schedule: earlier edits are not kept.
import type { NightOverlay, TemperatureFormat } from '@free-sleep/shared';
import { useQuery } from '@tanstack/react-query';
import { formatDegrees } from '@/pages/Control/wording';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { temperatureColor } from '@/lib/temperature';
import { formatDuration, formatTime } from '@/lib/time';
import { useTRPC } from '@/lib/trpc';
import { useSelectedSide } from '@/state/useSelectedSide';

const FLAG_TEXT = {
  'empty-while-on': 'Bed on, nobody in it',
  'in-bed-past-schedule': 'In bed after the schedule switched off',
} as const;
/** A temperature segment narrower than this share of the night has no room for its label. */
const LABEL_MIN_SHARE = 0.08;

type Span = { from: number; to: number };

const percent = (value: number, window: Span) =>
  `${String(((value - window.from) / (window.to - window.from)) * 100)}%`;
const share = (span: Span, window: Span) => (span.to - span.from) / (window.to - window.from);

/** The scheduled-on span cut at each temperature step, each piece with the step it runs under. */
function temperatureSegments(overlay: NightOverlay): (Span & { temperatureF: number })[] {
  return overlay.scheduledOn.flatMap((span) => {
    const inside = overlay.steps.filter((step) => step.at > span.from && step.at < span.to);
    const first = overlay.steps.findLast((step) => step.at <= span.from) ?? overlay.steps[0];
    if (first === undefined) return [];
    const starts = [{ at: span.from, temperatureF: first.temperatureF }, ...inside];
    return starts.map((start, index) => ({
      from: start.at,
      to: starts[index + 1]?.at ?? span.to,
      temperatureF: start.temperatureF,
    }));
  });
}

function Track({
  label,
  window,
  now,
  description,
  children,
}: {
  label: string;
  window: Span;
  now: number;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[4.5rem_1fr] items-center gap-2">
      <span className="text-muted-foreground text-xs">{label}</span>
      <div
        role="img"
        aria-label={description}
        className="relative h-7 overflow-hidden rounded-[10px] bg-white/6"
      >
        {children}
        {now > window.from && now < window.to && (
          <span
            aria-hidden
            className="absolute inset-y-0 w-px bg-white/70"
            style={{ left: percent(now, window) }}
          />
        )}
      </div>
    </div>
  );
}

function Night({
  title,
  overlay,
  now,
  timeZone,
  temperatureFormat,
}: {
  title: string;
  overlay: NightOverlay;
  now: number;
  timeZone: string;
  temperatureFormat: TemperatureFormat;
}) {
  const { window } = overlay;
  const scheduleText =
    overlay.scheduledOn.length === 0
      ? 'Not scheduled on'
      : `Scheduled on ${overlay.scheduledOn.map((span) => `${formatTime(span.from, timeZone)} to ${formatTime(span.to, timeZone)}`).join(', ')}`;
  const inBedText =
    overlay.inBed.length === 0
      ? 'Nobody in bed'
      : `In bed ${overlay.inBed.map((span) => `${formatTime(span.from, timeZone)} to ${formatTime(span.to, timeZone)}`).join(', ')}`;
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="text-[13px] font-semibold">{title}</h3>
      <Track label="Schedule" window={window} now={now} description={scheduleText}>
        {temperatureSegments(overlay).map((segment) => (
          <span
            key={segment.from}
            className="absolute inset-y-0 flex items-center overflow-hidden pl-1.5 text-[11px] font-semibold whitespace-nowrap text-black/80"
            style={{
              left: percent(segment.from, window),
              width: `${String(share(segment, window) * 100)}%`,
              backgroundColor: temperatureColor(segment.temperatureF, 0.72, 0.9),
            }}
          >
            {share(segment, window) >= LABEL_MIN_SHARE &&
              formatDegrees(segment.temperatureF, temperatureFormat)}
          </span>
        ))}
      </Track>
      <Track label="In bed" window={window} now={now} description={inBedText}>
        {overlay.inBed.map((span) => (
          <span
            key={span.from}
            className="absolute inset-y-0 bg-[#5fc88c]"
            style={{
              left: percent(span.from, window),
              width: `${String(share(span, window) * 100)}%`,
            }}
          />
        ))}
      </Track>
      <div className="text-muted-foreground grid grid-cols-[4.5rem_1fr] gap-2 text-[11px] tabular-nums">
        <span />
        <div className="flex justify-between">
          {[0, 0.25, 0.5, 0.75, 1].map((fraction) => (
            <span key={fraction}>
              {formatTime(window.from + fraction * (window.to - window.from), timeZone)}
            </span>
          ))}
        </div>
      </div>
      {overlay.flags.length > 0 && (
        <ul aria-label={`${title}: differences from the schedule`} className="flex flex-col gap-1">
          {overlay.flags.map((flag) => (
            <li key={`${flag.kind}-${String(flag.from)}`} className="text-xs text-[#e3b34a]">
              {FLAG_TEXT[flag.kind]} · {formatDuration(flag.to - flag.from)} (
              {formatTime(flag.from, timeZone)} to {formatTime(flag.to, timeZone)})
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function ScheduleOverlay({
  timeZone,
  temperatureFormat,
}: {
  timeZone: string;
  temperatureFormat: TemperatureFormat;
}) {
  const { side } = useSelectedSide();
  const trpc = useTRPC();
  const overlay = useQuery({
    ...trpc.schedules.overlay.queryOptions({ side }),
    refetchInterval: 60_000,
  });
  if (overlay.isPending) return <Skeleton className="h-56 rounded-[22px]" />;
  if (overlay.isError)
    return (
      <p role="alert" className="text-destructive text-sm">
        Could not load the schedule overlay: {overlay.error.message}
      </p>
    );
  const [lastNight, tonight] = overlay.data;
  const now = Math.floor(overlay.dataUpdatedAt / 1000);
  return (
    <Card className="gap-4 p-4.5">
      <h2 className="text-[15px] font-semibold">Schedule and sleep</h2>
      {lastNight && (
        <Night
          title="Last night"
          overlay={lastNight}
          now={now}
          timeZone={timeZone}
          temperatureFormat={temperatureFormat}
        />
      )}
      {tonight && (
        <Night
          title="Tonight"
          overlay={tonight}
          now={now}
          timeZone={timeZone}
          temperatureFormat={temperatureFormat}
        />
      )}
      <p className="text-muted-foreground text-xs">
        Both nights use today's schedule. The line marks now.
      </p>
    </Card>
  );
}
