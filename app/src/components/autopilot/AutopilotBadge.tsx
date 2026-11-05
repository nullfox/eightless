import type { Side, TemperatureFormat } from '@free-sleep/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useTRPC } from '@/lib/trpc';
import { formatTemperatureDelta, REASON_LABEL } from './format.ts';

/** Control page: what Autopilot is doing to this side right now, and a one-tap pause (P8-9). */
export function AutopilotBadge({
  side,
  temperatureFormat,
}: {
  side: Side;
  temperatureFormat: TemperatureFormat;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const tonight = useQuery({
    ...trpc.autopilot.tonight.queryOptions({ side }),
    refetchInterval: 60_000,
  });
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: trpc.autopilot.tonight.queryKey({ side }) });
  const pause = useMutation(trpc.autopilot.pauseTonight.mutationOptions({ onSuccess: refresh }));
  const resume = useMutation(trpc.autopilot.resume.mutationOptions({ onSuccess: refresh }));

  const config = tonight.data?.config;
  if (!config?.enabled) return null;
  const latest = tonight.data?.decisions.at(-1);
  // The Pod's clock, not the phone's.
  const paused = tonight.data !== undefined && config.pausedUntil > tonight.data.now;
  const label =
    latest === undefined
      ? 'Autopilot on'
      : latest.kind === 'suspended'
        ? `Autopilot: ${REASON_LABEL[latest.reason]}`
        : latest.offsetF === 0
          ? 'Autopilot: on schedule'
          : `${formatTemperatureDelta(latest.offsetF, temperatureFormat)}, ${REASON_LABEL[latest.reason]}`;

  return (
    <div className="bg-card flex flex-wrap items-center gap-3 rounded-[22px] py-2 pr-2 pl-4">
      <Sparkles aria-hidden className="size-4.5 shrink-0" />
      <span className="min-w-0 flex-1 text-sm font-medium">{label}</span>
      {paused ? (
        <Button
          variant="secondary"
          size="sm"
          disabled={resume.isPending}
          onClick={() => {
            resume.mutate({ side });
          }}
        >
          Resume Autopilot
        </Button>
      ) : (
        <Button
          variant="secondary"
          size="sm"
          disabled={pause.isPending}
          onClick={() => {
            pause.mutate({ side });
          }}
        >
          Pause tonight
        </Button>
      )}
    </div>
  );
}
