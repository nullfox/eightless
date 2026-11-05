import { TEMPERATURE_F, type DailySchedule, type TemperatureFormat } from '@free-sleep/shared';
import { Minus, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatTemperature } from '@/lib/temperature';
import { formatClockTime } from '@/lib/time';
import type { EditDay } from './dayEdit.ts';
import { selectClass } from './selectClass.ts';
import { isWithinPowerWindow, nextStep, nightOrder } from './scheduleRules.ts';

const TEMPERATURES = Array.from(
  { length: TEMPERATURE_F.max - TEMPERATURE_F.min + 1 },
  (_, index) => TEMPERATURE_F.min + index,
);

type Props = { schedule: DailySchedule; edit: EditDay; format: TemperatureFormat };

/** The night's target changes, in the order they run. */
export function TemperatureSteps({ schedule, edit, format }: Props) {
  const { power, temperatures } = schedule;
  const setTemperatures = (
    change: (current: DailySchedule['temperatures']) => DailySchedule['temperatures'],
  ) => {
    edit((day) => ({ ...day, temperatures: change(day.temperatures) }));
  };

  // A time edit lands on blur, so the list does not re-sort under the picker. False = rejected.
  const moveStep = (from: string, to: string): boolean => {
    if (to === from) return true;
    if (to === '') return false;
    if (to in temperatures) {
      toast.error(`There is already a step at ${formatClockTime(to)}.`);
      return false;
    }
    setTemperatures(({ [from]: moved, ...rest }) =>
      moved === undefined ? rest : { ...rest, [to]: moved },
    );
    return true;
  };

  const add = () => {
    const step = nextStep(schedule);
    if (step.time in temperatures) return;
    setTemperatures((current) => ({ ...current, [step.time]: step.temperatureF }));
  };

  return (
    <div className="flex flex-col gap-3">
      {nightOrder(schedule).length === 0 && (
        <p className="text-muted-foreground">
          No changes: the bed stays at the power-on temperature all night.
        </p>
      )}
      <ul className="flex flex-col gap-3">
        {nightOrder(schedule).map(([time, temperatureF]) => {
          const label = formatClockTime(time);
          const inWindow = isWithinPowerWindow(time, power);
          return (
            <li key={time} className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <Input
                  type="time"
                  className="min-h-11 w-36"
                  defaultValue={time}
                  aria-label={`Time of the ${label} step`}
                  aria-invalid={!inWindow}
                  onBlur={(event) => {
                    if (!moveStep(time, event.currentTarget.value))
                      event.currentTarget.value = time;
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur();
                  }}
                />
                <select
                  className={selectClass}
                  aria-label={`Temperature at ${label}`}
                  value={temperatureF}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    setTemperatures((current) => ({ ...current, [time]: value }));
                  }}
                >
                  {TEMPERATURES.map((option) => (
                    <option key={option} value={option}>
                      {formatTemperature(option, format)}
                    </option>
                  ))}
                </select>
                <Button
                  variant="ghost"
                  className="text-destructive size-11"
                  aria-label={`Remove the ${label} step`}
                  onClick={() => {
                    setTemperatures(({ [time]: _removed, ...rest }) => rest);
                  }}
                >
                  <Minus />
                </Button>
              </div>
              {!inWindow && (
                <p className="text-destructive text-sm">
                  Outside the power schedule ({formatClockTime(power.on)} to{' '}
                  {formatClockTime(power.off)}).
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <Button variant="secondary" className="min-h-11 self-start" onClick={add}>
        <Plus aria-hidden />
        Add step
      </Button>
    </div>
  );
}
