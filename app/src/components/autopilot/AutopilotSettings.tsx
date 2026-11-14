import {
  AUTOPILOT_HARD_MAX_DELTA_F,
  AUTOPILOT_MODES,
  MANUAL_HOLDS,
  PROFILE_PARAMETERS,
  type AutopilotMode,
  type AutopilotProfile,
  type AutopilotRules,
  type ManualHold,
  type Side,
  type SideAutopilotConfig,
} from '@free-sleep/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { formatTemperature } from '@/lib/temperature';
import { formatTime } from '@/lib/time';
import { useTRPC } from '@/lib/trpc';
import { REASON_LABEL } from './format.ts';

const MODE_LABEL: Record<AutopilotMode, string> = {
  off: 'Off',
  'dry-run': 'Dry run',
  active: 'Active',
};
const MODE_HINT: Record<AutopilotMode, string> = {
  off: 'Autopilot does nothing.',
  'dry-run':
    'Autopilot decides every 5 minutes and logs what it would do, but sends nothing to the Pod. The morning brief says what it would have changed.',
  active: 'Autopilot sends its changes to the Pod.',
};

const RULES: { key: keyof AutopilotRules; title: string; explanation: string }[] = [
  {
    key: 'phaseCurve',
    title: 'Night curve',
    explanation: 'Slightly cooler in the first half of the night, slightly warmer in the second.',
  },
  {
    key: 'elevatedHeartRate',
    title: 'Cool when restless',
    explanation:
      'If your heart rate stays above your usual for tonight for two readings in a row, cool by 1° for a while. Heart rate is compared only with your own night.',
  },
  {
    key: 'preWake',
    title: 'Warm before the alarm',
    explanation:
      'Warms gradually in the 45 minutes before an alarm, never above the alarm temperature.',
  },
];

const HOLD_LABEL: Record<ManualHold, string> = {
  '15m': '15 minutes',
  '30m': '30 minutes',
  '1h': '1 hour',
  '2h': '2 hours',
  'until-schedule-change': "Until the schedule's next change (at least 1 hour)",
};

const BACKTEST_NIGHTS = 5;

/** What this side's current settings would have done on the last nights, from stored data. */
function Backtest({ side }: { side: Side }) {
  const trpc = useTRPC();
  const [requested, setRequested] = useState(false);
  const settings = useQuery(trpc.settings.get.queryOptions());
  const backtest = useQuery({
    ...trpc.autopilot.backtest.queryOptions({ side, nights: BACKTEST_NIGHTS }),
    enabled: requested,
    // The settings above can change while the result is on screen; ask again then.
    staleTime: 0,
  });
  const timeZone = settings.data?.timeZone;
  const temperatureFormat = settings.data?.temperatureFormat ?? 'fahrenheit';
  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-muted-foreground text-xs">
          Replay your last {BACKTEST_NIGHTS} nights with these settings. Uses today's schedule.
        </p>
        <Button
          variant="secondary"
          size="sm"
          disabled={backtest.isFetching}
          onClick={() => {
            if (requested) void backtest.refetch();
            else setRequested(true);
          }}
        >
          {backtest.isFetching ? 'Replaying…' : 'Backtest'}
        </Button>
      </div>
      {backtest.isError && (
        <p role="alert" className="text-destructive text-xs">
          Could not replay: {backtest.error.message}
        </p>
      )}
      {backtest.data && timeZone !== undefined && (
        <ul aria-label={`${side} side backtest`} className="grid gap-1.5 text-xs">
          {backtest.data.map((night) => (
            <li key={night.night} className="grid gap-0.5">
              <span className="font-medium tabular-nums">{night.night}</span>
              {!night.inBed ? (
                <span className="text-muted-foreground">Nobody in bed on this side.</span>
              ) : night.changes.length === 0 ? (
                <span className="text-muted-foreground">No changes.</span>
              ) : (
                <span className="text-muted-foreground tabular-nums">
                  {night.changes
                    .map(
                      (change) =>
                        `${formatTime(change.at, timeZone)} to ${formatTemperature(change.targetF, temperatureFormat)} (${REASON_LABEL[change.reason]})`,
                    )
                    .join(', ')}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SideAutopilot({ side, config }: { side: Side; config: SideAutopilotConfig }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const save = useMutation(
    trpc.autopilot.setConfig.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: trpc.autopilot.getConfig.queryKey() }),
      onError: (error) => toast.error(error.message),
    }),
  );
  const update = (change: Partial<SideAutopilotConfig>) => {
    save.mutate({ side, config: { ...config, ...change } });
  };
  const sideName = side === 'left' ? 'Left' : 'Right';
  const id = (name: string) => `autopilot-${side}-${name}`;

  return (
    <div role="group" aria-label={`${sideName} side Autopilot`} className="flex flex-col pb-1">
      <div className="flex flex-col gap-2 py-3">
        <Label id={id('mode-label')} className="text-[15px] font-normal">
          {sideName} side
        </Label>
        <ToggleGroup
          type="single"
          spacing={0}
          aria-labelledby={id('mode-label')}
          value={config.mode}
          onValueChange={(mode) => {
            // Radix reports '' when the selected item is pressed again; a mode is always chosen.
            const next = AUTOPILOT_MODES.find((entry) => entry === mode);
            if (next !== undefined) update({ mode: next });
          }}
        >
          {AUTOPILOT_MODES.map((mode) => (
            <ToggleGroupItem key={mode} value={mode} variant="default">
              {MODE_LABEL[mode]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <p className="text-muted-foreground text-xs">{MODE_HINT[config.mode]}</p>
      </div>
      {config.mode !== 'off' && (
        <div className="flex flex-col gap-4 pb-3">
          <div className="grid gap-2">
            <Label htmlFor={id('profile')} className="text-muted-foreground text-xs font-normal">
              Profile
            </Label>
            <Select
              value={config.profile}
              onValueChange={(profile: AutopilotProfile) => {
                update({ profile, maxDeltaF: PROFILE_PARAMETERS[profile].maxDeltaF });
              }}
            >
              <SelectTrigger id={id('profile')} className="min-h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="conservative">Conservative (up to ±2°F)</SelectItem>
                <SelectItem value="standard">Standard (up to ±3°F)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={id('hold')} className="text-muted-foreground text-xs font-normal">
              After you change the temperature, Autopilot waits
            </Label>
            <Select
              value={config.manualHold}
              onValueChange={(manualHold: ManualHold) => {
                update({ manualHold });
              }}
            >
              <SelectTrigger id={id('hold')} className="min-h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MANUAL_HOLDS.map((hold) => (
                  <SelectItem key={hold} value={hold}>
                    {HOLD_LABEL[hold]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1">
            <Label htmlFor={id('max')} className="text-muted-foreground text-xs font-normal">
              Largest change from your schedule: {config.maxDeltaF}°F
            </Label>
            <Slider
              id={id('max')}
              min={0}
              max={AUTOPILOT_HARD_MAX_DELTA_F}
              step={1}
              value={[config.maxDeltaF]}
              onValueCommit={([maxDeltaF]) => {
                if (maxDeltaF !== undefined) update({ maxDeltaF });
              }}
              aria-label="Largest change from your schedule in °F"
            />
          </div>
          {RULES.map((rule) => (
            <div key={rule.key} className="flex items-start justify-between gap-3">
              <div className="grid gap-0.5">
                <Label htmlFor={id(rule.key)} className="text-[15px] font-normal">
                  {rule.title}
                </Label>
                <p className="text-muted-foreground text-xs">{rule.explanation}</p>
              </div>
              <Switch
                id={id(rule.key)}
                checked={config.rules[rule.key]}
                onCheckedChange={(checked) => {
                  update({ rules: { ...config.rules, [rule.key]: checked } });
                }}
              />
            </div>
          ))}
          <Backtest side={side} />
        </div>
      )}
    </div>
  );
}

/**
 * Settings page rows: what Autopilot does, then each side. Off by default for each side.
 * The page puts these inside its Autopilot group.
 */
export function AutopilotSettings() {
  const trpc = useTRPC();
  const config = useQuery(trpc.autopilot.getConfig.queryOptions());
  return (
    <>
      <p className="text-muted-foreground py-3.5 text-xs leading-relaxed">
        Small, bounded adjustments on top of your schedule, using presence and heart rate. It never
        goes further than the limit you set, stops while you change the temperature yourself, and
        logs every decision. It does not detect sleep stages.
      </p>
      {config.data && (
        <>
          <SideAutopilot side="left" config={config.data.left} />
          <SideAutopilot side="right" config={config.data.right} />
        </>
      )}
    </>
  );
}
