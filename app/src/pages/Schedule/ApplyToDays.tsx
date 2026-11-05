import { DAYS_OF_WEEK, type DayOfWeek } from '@free-sleep/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { dayName, shortDayName } from './dayNames.ts';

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
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((preset) => (
          <Button
            key={preset.label}
            variant="secondary"
            className="min-h-11"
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
        variant="outline"
        spacing={0}
        value={targets}
        onValueChange={(values) => {
          setPicked(values.filter(isDay));
        }}
        aria-label="Days to copy to"
        className="w-full"
      >
        {DAYS_OF_WEEK.map((option) => (
          <ToggleGroupItem
            key={option}
            value={option}
            disabled={option === day}
            aria-label={dayName(option)}
            className="min-h-11 flex-1 px-0"
          >
            {shortDayName(option)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Button
        className="min-h-11 self-start"
        disabled={targets.length === 0}
        onClick={() => {
          onApply(targets);
          setPicked([]);
        }}
      >
        Copy {dayName(day)} to {targets.length === 1 ? '1 day' : `${String(targets.length)} days`}
      </Button>
    </div>
  );
}
