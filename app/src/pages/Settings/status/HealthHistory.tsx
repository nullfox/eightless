// The last 24 hours of each health component, as a coloured strip per component, and a list of
// the incidents in them. Components that were fine all day are folded into one line.
import type { HealthHistory as History, HealthSegment } from '@free-sleep/shared';
import { useQuery } from '@tanstack/react-query';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTime, formatDuration } from '@/lib/time';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { SettingsGroup } from '../SettingsLayout.tsx';
import { StatusChip } from './StatusChip.tsx';

const LEGEND: { status: HealthSegment['status']; label: string; colour: string }[] = [
  { status: 'ok', label: 'Running', colour: 'bg-[#5fc88c]' },
  { status: 'degraded', label: 'Degraded', colour: 'bg-[#e3b34a]' },
  { status: 'failed', label: 'Down', colour: 'bg-[#ef7b7b]' },
  { status: 'unrecorded', label: 'Not recorded', colour: 'bg-white/12' },
];
const colourOf = (status: HealthSegment['status']) =>
  LEGEND.find((entry) => entry.status === status)?.colour ?? '';
const labelOf = (status: HealthSegment['status']) =>
  LEGEND.find((entry) => entry.status === status)?.label ?? status;

/** "Down for 1h 5m, degraded for 12m" — the strip in words, for screen readers. */
function describeStrip(segments: readonly HealthSegment[]): string {
  const seconds = new Map<HealthSegment['status'], number>();
  for (const segment of segments)
    seconds.set(segment.status, (seconds.get(segment.status) ?? 0) + segment.to - segment.from);
  const problems = (['failed', 'degraded', 'unrecorded'] as const).flatMap((status) => {
    const total = seconds.get(status);
    return total === undefined
      ? []
      : [`${labelOf(status).toLowerCase()} for ${formatDuration(total)}`];
  });
  return problems.length === 0 ? 'running all day' : problems.join(', ');
}

function Strip({
  component,
  segments,
  from,
  to,
}: {
  component: string;
  segments: HealthSegment[];
  from: number;
  to: number;
}) {
  const span = to - from;
  return (
    <li className="flex flex-col gap-1.5 py-3">
      <span className="text-[15px] break-all">{component}</span>
      <div
        role="img"
        aria-label={`${component}: ${describeStrip(segments)}`}
        className="flex h-3 w-full overflow-hidden rounded-full bg-white/6"
      >
        {segments.map((segment) => (
          <span
            key={`${String(segment.from)}-${segment.status}`}
            className={cn('h-full', colourOf(segment.status))}
            style={{ width: `${String(((segment.to - segment.from) / span) * 100)}%` }}
          />
        ))}
      </div>
    </li>
  );
}

function Incidents({ history, timeZone }: { history: History; timeZone: string | undefined }) {
  if (history.incidents.length === 0)
    return <p className="text-muted-foreground py-4 text-sm">No incidents in the last 24 hours.</p>;
  return (
    <ul aria-label="Incidents" className="flex flex-col divide-y divide-white/8">
      {history.incidents.map((incident) => (
        <li
          key={`${incident.component}-${String(incident.from)}`}
          className="flex items-start gap-3 py-3"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h3 className="text-[15px] break-all">{incident.component}</h3>
            <p className="text-muted-foreground text-xs break-words">{incident.message}</p>
            {timeZone !== undefined && (
              <p className="text-muted-foreground text-xs tabular-nums">
                {formatDateTime(incident.from, timeZone)}
                {incident.to === null
                  ? ' · still going on'
                  : ` · ${formatDuration(incident.to - incident.from)}`}
              </p>
            )}
          </div>
          <StatusChip
            tone={incident.status === 'failed' ? 'failed' : 'active'}
            label={incident.status === 'failed' ? 'Down' : 'Degraded'}
          />
        </li>
      ))}
    </ul>
  );
}

export function HealthHistory({
  timeZone,
  refreshMs,
}: {
  timeZone: string | undefined;
  refreshMs: number;
}) {
  const trpc = useTRPC();
  const history = useQuery({
    ...trpc.system.healthHistory.queryOptions(),
    refetchInterval: refreshMs,
  });
  if (history.isPending) return <Skeleton className="h-40" />;
  if (history.isError)
    return (
      <p role="alert" className="text-destructive py-4 text-sm">
        Could not load the last 24 hours: {history.error.message}
      </p>
    );
  const { strips, from, to } = history.data;
  const interesting = strips.filter((strip) =>
    strip.segments.some((segment) => segment.status !== 'ok'),
  );
  const quiet = strips.length - interesting.length;
  return (
    <>
      <SettingsGroup title="Last 24 hours">
        <ul
          aria-label="Legend"
          className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 py-3 text-xs"
        >
          {LEGEND.map((entry) => (
            <li key={entry.status} className="flex items-center gap-1.5">
              <span aria-hidden className={cn('size-2.5 rounded-full', entry.colour)} />
              {entry.label}
            </li>
          ))}
        </ul>
        <ul aria-label="Component history" className="flex flex-col divide-y divide-white/8">
          {interesting.map((strip) => (
            <Strip key={strip.component} {...strip} from={from} to={to} />
          ))}
        </ul>
        {quiet > 0 && (
          <p className="text-muted-foreground py-3 text-sm">
            {quiet} other component{quiet === 1 ? '' : 's'} running all day
          </p>
        )}
        {timeZone !== undefined && (
          <p className="text-muted-foreground py-3 text-xs tabular-nums">
            {formatDateTime(from, timeZone)} to now. Checked every minute while the server runs.
          </p>
        )}
      </SettingsGroup>
      <SettingsGroup title="Incidents">
        <Incidents history={history.data} timeZone={timeZone} />
      </SettingsGroup>
    </>
  );
}
