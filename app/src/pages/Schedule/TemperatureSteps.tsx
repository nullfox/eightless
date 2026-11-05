import { TEMPERATURE_F, type DailySchedule, type TemperatureFormat } from '@free-sleep/shared';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { formatTemperature, temperatureColor } from '@/lib/temperature';
import { formatClockTime } from '@/lib/time';
import type { EditDay } from './dayEdit.ts';
import { isWithinPowerWindow, nextStep, nightOrder } from './scheduleRules.ts';
import { Stepper } from './Stepper.tsx';

type Props = { schedule: DailySchedule; edit: EditDay; format: TemperatureFormat };

/** The start temperature and the night's target changes, in the order they run. */
export function TemperatureSteps({ schedule, edit, format }: Props) {
  const { power, temperatures } = schedule;
  const steps = nightOrder(schedule);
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
    <section
      aria-label="Temperatures"
      className="bg-card flex flex-col rounded-[22px] px-4 pt-1.5 pb-4"
    >
      <div className="flex min-h-14 items-center gap-3 border-b border-white/8 py-1.5">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-[15px] font-semibold">Start temperature</span>
          <span className="text-muted-foreground text-xs">{formatClockTime(power.on)}</span>
        </div>
        <Stepper
          label="Start temperature"
          value={power.onTemperature}
          display={formatTemperature(power.onTemperature, format)}
          min={TEMPERATURE_F.min}
          max={TEMPERATURE_F.max}
          step={1}
          disabled={!power.enabled}
          onChange={(onTemperature) => {
            edit((day) => ({ ...day, power: { ...day.power, onTemperature } }));
          }}
        />
      </div>
      {steps.length === 0 && (
        <p className="text-muted-foreground border-b border-white/8 py-3 text-sm">
          No changes: the bed stays at the start temperature all night.
        </p>
      )}
      <ul>
        {steps.map(([time, temperatureF]) => {
          const label = formatClockTime(time);
          const inWindow = isWithinPowerWindow(time, power);
          return (
            <li key={time} className="flex flex-col gap-1 border-b border-white/8 py-2">
              {/* Wraps to two lines on narrow phones instead of overlapping. */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <div className="flex flex-[1_0_auto] items-center gap-2.5">
                  <span
                    aria-hidden
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ background: temperatureColor(temperatureF, 0.7) }}
                  />
                  <input
                    type="time"
                    className="focus-visible:ring-ring aria-invalid:text-destructive min-h-11 w-24 shrink-0 rounded-lg bg-transparent text-base font-semibold [color-scheme:dark] outline-none focus-visible:ring-2 [&::-webkit-calendar-picker-indicator]:hidden"
                    defaultValue={time}
                    aria-label={`Time of the ${label} step`}
                    aria-invalid={!inWindow}
                    aria-describedby={inWindow ? undefined : `step-${time}-note`}
                    onBlur={(event) => {
                      if (!moveStep(time, event.currentTarget.value))
                        event.currentTarget.value = time;
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.currentTarget.blur();
                    }}
                  />
                </div>
                <div className="ml-auto flex items-center gap-1">
                  <Stepper
                    label={`Temperature at ${label}`}
                    value={temperatureF}
                    display={formatTemperature(temperatureF, format)}
                    min={TEMPERATURE_F.min}
                    max={TEMPERATURE_F.max}
                    step={1}
                    onChange={(value) => {
                      setTemperatures((current) => ({ ...current, [time]: value }));
                    }}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="rounded-[12px] text-white/65"
                    aria-label={`Remove the ${label} step`}
                    onClick={() => {
                      setTemperatures(({ [time]: _removed, ...rest }) => rest);
                    }}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </div>
              </div>
              {!inWindow && (
                <p id={`step-${time}-note`} className="text-destructive text-xs">
                  Outside the power schedule ({formatClockTime(power.on)} to{' '}
                  {formatClockTime(power.off)}).
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <Button variant="outline" className="mt-3.5 border-dashed border-white/25" onClick={add}>
        <Plus aria-hidden />
        Add temperature change
      </Button>
    </section>
  );
}
