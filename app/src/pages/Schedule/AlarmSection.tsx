import type { DailySchedule, Side } from '@free-sleep/shared';
import { useMutation } from '@tanstack/react-query';
import { AlarmClock, LoaderCircle, Vibrate } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useTRPC } from '@/lib/trpc';
import { formatClockTime } from '@/lib/time';
import type { EditDay } from './dayEdit.ts';
import { Stepper } from './Stepper.tsx';

const DURATION_SECONDS = { min: 10, max: 180, step: 10 } as const;
const PATTERNS = [
  { value: 'rise', label: 'Rise' },
  { value: 'double', label: 'Double' },
] as const;
const TEST_SECONDS = 10;

type Props = {
  side: Side;
  schedule: DailySchedule;
  edit: EditDay;
  /** Why the alarm time cannot be saved, if it cannot. */
  issue: string | undefined;
};

/** One labelled row of the alarm card. */
function Row({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-14 items-center gap-3 border-t border-white/8 py-1.5">
      {children}
    </div>
  );
}

export function AlarmSection({ side, schedule, edit, issue }: Props) {
  const trpc = useTRPC();
  const { alarm, power } = schedule;
  const [testing, setTesting] = useState(false);
  const trigger = useMutation(
    trpc.alarm.trigger.mutationOptions({
      onError: (error) => {
        toast.error(`The test alarm did not start: ${error.message}`);
      },
    }),
  );
  const setAlarm = (patch: Partial<DailySchedule['alarm']>) => {
    edit((day) => ({ ...day, alarm: { ...day.alarm, ...patch } }));
  };
  const pattern = PATTERNS.find((option) => option.value === alarm.vibrationPattern);

  const testAlarm = () => {
    trigger.mutate(
      {
        side,
        vibrationIntensity: alarm.vibrationIntensity,
        vibrationPattern: alarm.vibrationPattern,
        duration: TEST_SECONDS,
        force: true,
      },
      {
        onSuccess: () => {
          setTesting(true);
          setTimeout(() => {
            setTesting(false);
          }, TEST_SECONDS * 1000);
        },
      },
    );
  };

  const subtitle = !power.enabled
    ? 'Only rings when the power schedule is on'
    : alarm.enabled
      ? `${formatClockTime(alarm.time)} · ${pattern?.label ?? alarm.vibrationPattern}`
      : 'Off';

  return (
    <section aria-label="Alarm" className="bg-card flex flex-col rounded-[22px] px-4.5 py-1.5">
      <div className="flex min-h-15 items-center gap-3">
        <AlarmClock aria-hidden className="size-5.5 shrink-0" />
        <div className="flex min-w-0 flex-1 flex-col">
          <Label htmlFor="alarm-enabled" className="text-[15px] leading-normal font-semibold">
            Vibration alarm
          </Label>
          <span className="text-muted-foreground text-xs">{subtitle}</span>
        </div>
        <Switch
          id="alarm-enabled"
          checked={alarm.enabled}
          disabled={!power.enabled}
          onCheckedChange={(enabled) => {
            setAlarm({ enabled });
          }}
        />
      </div>
      {power.enabled && alarm.enabled && (
        <>
          <Row>
            <Label htmlFor="alarm-time" className="flex-1 text-[15px] font-normal">
              Time
            </Label>
            <Input
              id="alarm-time"
              type="time"
              className="w-auto px-3 font-semibold [color-scheme:dark]"
              value={alarm.time}
              aria-invalid={issue !== undefined}
              aria-describedby={issue === undefined ? undefined : 'alarm-issue'}
              onChange={(event) => {
                setAlarm({ time: event.target.value });
              }}
            />
          </Row>
          {issue !== undefined && (
            <p id="alarm-issue" className="text-destructive pb-2 text-sm">
              {issue}
            </p>
          )}
          <Row>
            <span id="alarm-pattern" className="flex-1 text-[15px]">
              Pattern
            </span>
            <ToggleGroup
              type="single"
              variant="default"
              spacing={0}
              aria-labelledby="alarm-pattern"
              className="w-auto"
              value={alarm.vibrationPattern}
              onValueChange={(value) => {
                const picked = PATTERNS.find((option) => option.value === value);
                if (picked) setAlarm({ vibrationPattern: picked.value });
              }}
            >
              {PATTERNS.map((option) => (
                <ToggleGroupItem key={option.value} value={option.value} variant="default">
                  {option.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Row>
          <Row>
            <span className="flex-1 text-[15px]">Duration</span>
            <Stepper
              label="Duration"
              value={alarm.duration}
              display={`${String(alarm.duration)} s`}
              min={DURATION_SECONDS.min}
              max={DURATION_SECONDS.max}
              step={DURATION_SECONDS.step}
              onChange={(duration) => {
                setAlarm({ duration });
              }}
            />
          </Row>
          <div className="flex flex-col gap-1 border-t border-white/8 py-3">
            <span id="alarm-intensity" className="text-[15px]">
              Intensity {alarm.vibrationIntensity}%
            </span>
            <Slider
              aria-labelledby="alarm-intensity"
              min={1}
              max={100}
              step={1}
              value={[alarm.vibrationIntensity]}
              onValueChange={([value]) => {
                if (value !== undefined) setAlarm({ vibrationIntensity: value });
              }}
            />
          </div>
          <div className="flex flex-col gap-2 border-t border-white/8 pt-3.5 pb-3.5">
            <Button variant="secondary" disabled={testing || trigger.isPending} onClick={testAlarm}>
              <Vibrate aria-hidden />
              Test alarm
            </Button>
            {testing && (
              <p
                role="status"
                className="text-muted-foreground flex items-center justify-center gap-2 text-sm"
              >
                <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" />
                Alarm running now…
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
