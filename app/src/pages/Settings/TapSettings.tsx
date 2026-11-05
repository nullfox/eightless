// What each tap gesture on the cover does, per side. A change sends the whole tap for that
// gesture; the server replaces taps whole because they are a union.
import type { Gesture, Side, SideSettings, Tap } from '@free-sleep/shared';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { SelectField } from './SettingsLayout.tsx';
import { useUpdateSettings } from './useSettings.ts';

const GESTURES: readonly { gesture: Gesture; label: string }[] = [
  { gesture: 'doubleTap', label: 'Double tap' },
  { gesture: 'tripleTap', label: 'Triple tap' },
  { gesture: 'quadTap', label: 'Quadruple tap' },
];

const DEFAULT_TAP: { [Type in Tap['type']]: Extract<Tap, { type: Type }> } = {
  temperature: { type: 'temperature', change: 'increment', amount: 1 },
  alarm: { type: 'alarm', behavior: 'dismiss', snoozeDuration: 60, inactiveAlarmBehavior: 'power' },
};

const TYPE_OPTIONS = [
  { value: 'temperature', label: 'Change temperature' },
  { value: 'alarm', label: 'Alarm' },
] as const;
const CHANGE_OPTIONS = [
  { value: 'increment', label: 'Warmer' },
  { value: 'decrement', label: 'Cooler' },
] as const;
const BEHAVIOR_OPTIONS = [
  { value: 'dismiss', label: 'Dismiss' },
  { value: 'snooze', label: 'Snooze' },
] as const;
const INACTIVE_OPTIONS = [
  { value: 'power', label: 'Toggle power' },
  { value: 'none', label: 'Nothing' },
] as const;
const SNOOZE_OPTIONS = Array.from({ length: 10 }, (_, index) => ({
  value: String((index + 1) * 60),
  label: `${String(index + 1)} min`,
}));

/** 1 to 10 °F, plus the stored amount if it is something else (the schema allows 0 to 10). */
function amountOptions(current: number) {
  const amounts = Array.from({ length: 10 }, (_, index) => index + 1);
  if (!amounts.includes(current)) amounts.unshift(current);
  return amounts.map((amount) => ({ value: String(amount), label: `${String(amount)}°F` }));
}

/** The option whose value matches, so a select's string narrows back to the schema's type. */
function pick<Value extends string>(
  options: readonly { value: Value }[],
  value: string,
): Value | undefined {
  return options.find((option) => option.value === value)?.value;
}

function GestureSettings({
  side,
  gesture,
  label,
  tap,
}: {
  side: Side;
  gesture: Gesture;
  label: string;
  tap: Tap;
}) {
  const update = useUpdateSettings();
  const save = (next: Tap) => {
    const sideUpdate = { taps: { [gesture]: next } };
    update.mutate(side === 'left' ? { left: sideUpdate } : { right: sideUpdate });
  };
  const disabled = update.isPending;

  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border p-3">
      <legend className="px-1 text-sm font-medium">{label}</legend>
      <SelectField
        label="Action"
        value={tap.type}
        options={TYPE_OPTIONS}
        disabled={disabled}
        onChange={(value) => {
          const type = pick(TYPE_OPTIONS, value);
          if (type && type !== tap.type) save(DEFAULT_TAP[type]);
        }}
      />
      {tap.type === 'temperature' ? (
        <div className="grid grid-cols-2 gap-3">
          <SelectField
            label="Direction"
            value={tap.change}
            options={CHANGE_OPTIONS}
            disabled={disabled}
            onChange={(value) => {
              const change = pick(CHANGE_OPTIONS, value);
              if (change) save({ ...tap, change });
            }}
          />
          <SelectField
            label="Amount"
            value={String(tap.amount)}
            options={amountOptions(tap.amount)}
            disabled={disabled}
            onChange={(value) => {
              save({ ...tap, amount: Number(value) });
            }}
          />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <SelectField
              label="While ringing"
              value={tap.behavior}
              options={BEHAVIOR_OPTIONS}
              disabled={disabled}
              onChange={(value) => {
                const behavior = pick(BEHAVIOR_OPTIONS, value);
                if (behavior) save({ ...tap, behavior });
              }}
            />
            <SelectField
              label="Snooze for"
              value={String(tap.snoozeDuration)}
              options={SNOOZE_OPTIONS}
              disabled={disabled || tap.behavior !== 'snooze'}
              onChange={(value) => {
                save({ ...tap, snoozeDuration: Number(value) });
              }}
            />
          </div>
          <SelectField
            label="When no alarm is ringing"
            value={tap.inactiveAlarmBehavior}
            options={INACTIVE_OPTIONS}
            disabled={disabled}
            onChange={(value) => {
              const inactiveAlarmBehavior = pick(INACTIVE_OPTIONS, value);
              if (inactiveAlarmBehavior) save({ ...tap, inactiveAlarmBehavior });
            }}
          />
          <p className="text-muted-foreground text-sm">
            The Pod does not act on alarm taps yet; this choice is saved for when it does.
          </p>
        </>
      )}
    </fieldset>
  );
}

export function TapSettings({ side, sideSettings }: { side: Side; sideSettings: SideSettings }) {
  return (
    <Accordion type="single" collapsible>
      <AccordionItem value="taps">
        <AccordionTrigger className="min-h-11 items-center">Tap gestures</AccordionTrigger>
        <AccordionContent className="flex h-auto flex-col gap-3">
          {GESTURES.map(({ gesture, label }) => (
            <GestureSettings
              key={gesture}
              side={side}
              gesture={gesture}
              label={label}
              tap={sideSettings.taps[gesture]}
            />
          ))}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
