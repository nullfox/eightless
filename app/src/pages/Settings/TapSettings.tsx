// What each tap gesture on the cover does, per side. A change sends the whole tap for that
// gesture; the server replaces taps whole because they are a union.
import type { Gesture, Side, SideSettings, Tap } from '@free-sleep/shared';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { SelectField } from './SettingsLayout.tsx';
import { useUpdateSettings } from './useSettings.ts';

const GESTURES: readonly { gesture: Gesture; label: string }[] = [
  { gesture: 'doubleTap', label: 'Double tap' },
  { gesture: 'tripleTap', label: 'Triple tap' },
  { gesture: 'quadTap', label: 'Quadruple tap' },
];

// Alarm taps are not offered: the server does not act on them. A gesture stored as one (the
// default quadruple tap) shows as doing nothing and can be switched to a temperature tap.
const TEMPERATURE_TAP: Extract<Tap, { type: 'temperature' }> = {
  type: 'temperature',
  change: 'increment',
  amount: 1,
};

const CHANGE_OPTIONS = [
  { value: 'increment', label: 'Warmer' },
  { value: 'decrement', label: 'Cooler' },
] as const;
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
    <fieldset className="rounded-[14px] bg-black/20 p-3">
      {/* Floated so the legend sits inside the tinted box rather than on its edge. */}
      <legend className="float-left mb-2 w-full text-sm font-medium">{label}</legend>
      {tap.type === 'temperature' ? (
        <div className="clear-both grid grid-cols-2 gap-3">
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
        <div className="clear-both flex flex-wrap items-center justify-between gap-3">
          <p className="text-muted-foreground text-sm">Does nothing.</p>
          <Button
            variant="secondary"
            size="sm"
            disabled={disabled}
            onClick={() => {
              save(TEMPERATURE_TAP);
            }}
          >
            Use to change temperature
          </Button>
        </div>
      )}
    </fieldset>
  );
}

export function TapSettings({ side, sideSettings }: { side: Side; sideSettings: SideSettings }) {
  return (
    <Accordion type="single" collapsible>
      <AccordionItem value="taps" className="border-0">
        <AccordionTrigger className="min-h-14 text-[15px] font-normal">
          Tap gestures
        </AccordionTrigger>
        <AccordionContent className="flex h-auto flex-col gap-2">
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
