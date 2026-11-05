import { DAYS_OF_WEEK, type DayOfWeek } from '@free-sleep/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { DAYS_FROM_MONDAY, dayName, shortDayName } from './dayNames.ts';

const isDay = (value: string): value is DayOfWeek => DAYS_OF_WEEK.some((day) => day === value);

// Schedules are nights: the nights before work days are Sunday to Thursday (the old page's
// "Weekdays"), the weekend nights Friday and Saturday.
const PRESETS: { label: string; days: readonly DayOfWeek[] }[] = [
  { label: 'Sun–Thu nights', days: ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday'] },
  { label: 'Fri–Sat nights', days: ['friday', 'saturday'] },
  { label: 'Every night', days: DAYS_OF_WEEK },
];

/** Copies the selected day's schedule onto other days of the same side (into the draft). */
export function ApplyToDays({
  day,
  onApply,
}: {
  day: DayOfWeek;
  onApply: (days: DayOfWeek[]) => void;
}) {
  const [picked, setPicked] = useState<DayOfWeek[]>([]);
  const targets = picked.filter((candidate) => candidate !== day);

  return (
    <section
      aria-labelledby="apply-title"
      className="bg-card flex flex-col gap-3 rounded-[22px] p-4.5"
    >
      <div className="flex flex-col gap-0.5">
        <h2 id="apply-title" className="text-[15px] font-semibold">
          Also apply to
        </h2>
        <p className="text-muted-foreground text-xs">
          Copies this night&apos;s settings to the days you pick.
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map((preset) => (
          <Button
            key={preset.label}
            variant="secondary"
            size="sm"
            onClick={() => {
              setPicked([...preset.days]);
            }}
          >
            {preset.label}
          </Button>
        ))}
      </div>
      <ToggleGroup
        type="multiple"
        value={targets}
        onValueChange={(values) => {
          setPicked(values.filter(isDay));
        }}
        aria-label="Days to copy to"
        className="flex-wrap gap-1.5"
      >
        {DAYS_FROM_MONDAY.filter((option) => option !== day).map((option) => (
          <ToggleGroupItem key={option} value={option} className="flex-none px-3.5 text-[13px]">
            <span aria-hidden>{shortDayName(option)}</span>
            <span className="sr-only">{dayName(option)}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Button
        className="self-start"
        disabled={targets.length === 0}
        onClick={() => {
          onApply(targets);
          setPicked([]);
        }}
      >
        Copy {dayName(day)} to {targets.length === 1 ? '1 day' : `${String(targets.length)} days`}
      </Button>
    </section>
  );
}
