import {
  AUTOPILOT_HARD_MAX_DELTA_F,
  PROFILE_PARAMETERS,
  type AutopilotProfile,
  type AutopilotRules,
  type Side,
  type SideAutopilotConfig,
} from '@free-sleep/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import { useTRPC } from '@/lib/trpc';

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
    <div className="grid gap-4">
      <div className="flex min-h-11 items-center justify-between gap-4">
        <Label htmlFor={id('enabled')} className="text-base">
          {sideName} side
        </Label>
        <Switch
          id={id('enabled')}
          checked={config.enabled}
          onCheckedChange={(enabled) => {
            update({ enabled });
          }}
        />
      </div>
      {config.enabled && (
        <>
          <div className="grid gap-2">
            <Label htmlFor={id('profile')}>Profile</Label>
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
            <Label htmlFor={id('max')}>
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
            <div key={rule.key} className="flex items-start justify-between gap-4">
              <div className="grid gap-1">
                <Label htmlFor={id(rule.key)}>{rule.title}</Label>
                <p className="text-muted-foreground text-sm">{rule.explanation}</p>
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
        </>
      )}
    </div>
  );
}

/** Settings page section (P8-9). Off by default for each side. */
export function AutopilotSettings() {
  const trpc = useTRPC();
  const config = useQuery(trpc.autopilot.getConfig.queryOptions());
  return (
    <Card>
      <CardHeader>
        <CardTitle>Autopilot</CardTitle>
        <CardDescription>
          Small, bounded adjustments on top of your schedule, using presence and heart rate. It
          never goes further than the limit you set, stops while you change the temperature
          yourself, and logs every decision. It does not detect sleep stages.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        {config.data && (
          <>
            <SideAutopilot side="left" config={config.data.left} />
            <SideAutopilot side="right" config={config.data.right} />
          </>
        )}
      </CardContent>
    </Card>
  );
}
