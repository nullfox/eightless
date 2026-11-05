import type { DailySchedule, DayOfWeek, TemperatureFormat } from '@free-sleep/shared';
import { Moon, Sunrise, type LucideIcon } from 'lucide-react';
import type { MouseEvent } from 'react';
import { Switch } from '@/components/ui/switch';
import { formatClockTime } from '@/lib/time';
import { cn } from '@/lib/utils';
import type { EditDay } from './dayEdit.ts';
import { dayName } from './dayNames.ts';
import { NightStrip } from './NightStrip.tsx';

type Props = {
  day: DayOfWeek;
  schedule: DailySchedule;
  edit: EditDay;
  format: TemperatureFormat;
  /** Why the power times cannot be saved, if they cannot. */
  issue: string | undefined;
};

/** The day's card: power schedule switch, on/off times and the night strip. */
export function PowerSection({ day, schedule, edit, format, issue }: Props) {
  const { power } = schedule;
  const setPower = (patch: Partial<DailySchedule['power']>) => {
    edit((current) => ({ ...current, power: { ...current.power, ...patch } }));
  };

  return (
    <section
      aria-labelledby="day-title"
      className="bg-card flex flex-col gap-4.5 rounded-[22px] p-4.5"
    >
      <div className="flex min-h-11 items-center gap-3">
        <h2 id="day-title" className="flex-1 text-base font-semibold">
          {dayName(day)} schedule
        </h2>
        <Switch
          aria-label="Power schedule"
          checked={power.enabled}
          onCheckedChange={(enabled) => {
            setPower({ enabled });
          }}
        />
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <TimeTile
          label="Turns on"
          icon={Moon}
          value={power.on}
          issueId={undefined}
          onChange={(on) => {
            setPower({ on });
          }}
        />
        <TimeTile
          label="Turns off"
          icon={Sunrise}
          value={power.off}
          issueId={issue === undefined ? undefined : 'power-issue'}
          onChange={(off) => {
            setPower({ off });
          }}
        />
      </div>
      {issue !== undefined && (
        <p id="power-issue" className="text-destructive -mt-2 text-sm">
          {issue}
        </p>
      )}
      {power.enabled ? (
        <NightStrip schedule={schedule} format={format} />
      ) : (
        <p className="text-muted-foreground text-sm">
          The power schedule is off for {dayName(day)}.
        </p>
      )}
    </section>
  );
}

// Desktop browsers only open the time picker from its (hidden) icon, so open it on click.
function openPicker(event: MouseEvent<HTMLInputElement>) {
  if (typeof event.currentTarget.showPicker === 'function') event.currentTarget.showPicker();
}

/** A big time with an invisible time input over it: tapping anywhere opens the picker. */
function TimeTile({
  label,
  icon: Icon,
  value,
  issueId,
  onChange,
}: {
  label: string;
  icon: LucideIcon;
  value: string;
  /** The id of the message saying why this time cannot be saved. */
  issueId: string | undefined;
  onChange: (time: string) => void;
}) {
  return (
    <div
      className={cn(
        'focus-within:ring-ring relative flex min-w-0 flex-col gap-0.5 rounded-[16px] bg-black/20 px-3.5 py-3 focus-within:ring-2',
        issueId !== undefined && 'ring-destructive ring-2',
      )}
    >
      <span className="flex items-center gap-1 text-xs text-white/70">
        <Icon aria-hidden className="size-3.75" />
        {label}
      </span>
      <span className="text-lg font-semibold whitespace-nowrap min-[380px]:text-[22px]">
        {formatClockTime(value)}
      </span>
      <input
        type="time"
        aria-label={label}
        aria-invalid={issueId !== undefined}
        aria-describedby={issueId}
        value={value}
        onChange={(event) => {
          // Clearing the hidden input would leave no time; keep the last one instead.
          if (event.target.value !== '') onChange(event.target.value);
        }}
        onClick={openPicker}
        className="absolute inset-0 size-full cursor-pointer [color-scheme:dark] opacity-0"
      />
    </div>
  );
}
