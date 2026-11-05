import type { DailySchedule, Side } from '@free-sleep/shared';
import { useMutation } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useTRPC } from '@/lib/trpc';
import type { EditDay } from './dayEdit.ts';
import { selectClass } from './selectClass.ts';

const DURATIONS = Array.from({ length: 18 }, (_, index) => (index + 1) * 10);
const PATTERNS = ['rise', 'double'] as const;
const TEST_SECONDS = 10;

type Props = {
  side: Side;
  schedule: DailySchedule;
  edit: EditDay;
  /** Why the alarm time cannot be saved, if it cannot. */
  issue: string | undefined;
};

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

  if (!power.enabled) {
    return (
      <p className="text-muted-foreground">The alarm only rings when the power schedule is on.</p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-h-11 items-center justify-between gap-4">
        <Label htmlFor="alarm-enabled" className="text-base">
          Vibration alarm
        </Label>
        <Switch
          id="alarm-enabled"
          checked={alarm.enabled}
          onCheckedChange={(enabled) => {
            setAlarm({ enabled });
          }}
        />
      </div>
      {alarm.enabled && (
        <>
          <div className="grid gap-2">
            <Label htmlFor="alarm-time">Alarm time</Label>
            <Input
              id="alarm-time"
              type="time"
              className="min-h-11 w-36"
              value={alarm.time}
              aria-invalid={issue !== undefined}
              aria-describedby={issue === undefined ? undefined : 'alarm-issue'}
              onChange={(event) => {
                setAlarm({ time: event.target.value });
              }}
            />
            {issue !== undefined && (
              <p id="alarm-issue" className="text-destructive text-sm">
                {issue}
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="alarm-duration">Duration</Label>
              <select
                id="alarm-duration"
                className={selectClass}
                value={alarm.duration}
                onChange={(event) => {
                  setAlarm({ duration: Number(event.target.value) });
                }}
              >
                {DURATIONS.map((seconds) => (
                  <option key={seconds} value={seconds}>
                    {seconds} s
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="alarm-pattern">Pattern</Label>
              <select
                id="alarm-pattern"
                className={selectClass}
                value={alarm.vibrationPattern}
                onChange={(event) => {
                  const pattern = PATTERNS.find((option) => option === event.target.value);
                  if (pattern) setAlarm({ vibrationPattern: pattern });
                }}
              >
                <option value="rise">Rise</option>
                <option value="double">Double</option>
              </select>
            </div>
          </div>
          <div className="grid gap-1">
            <Label htmlFor="alarm-intensity">Intensity {alarm.vibrationIntensity}%</Label>
            <input
              id="alarm-intensity"
              type="range"
              className="h-11 w-full"
              min={1}
              max={100}
              step={1}
              value={alarm.vibrationIntensity}
              aria-valuetext={`${String(alarm.vibrationIntensity)}%`}
              onChange={(event) => {
                setAlarm({ vibrationIntensity: Number(event.target.value) });
              }}
            />
          </div>
          <div className="flex items-center justify-end gap-3">
            {testing && (
              <p role="status" className="text-muted-foreground flex items-center gap-2 text-sm">
                <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" />
                Alarm running now…
              </p>
            )}
            <Button
              variant="outline"
              className="min-h-11"
              disabled={testing || trigger.isPending}
              onClick={testAlarm}
            >
              Test alarm
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
