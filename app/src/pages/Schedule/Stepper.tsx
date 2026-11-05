import { Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';

type Props = {
  /** What is being changed, e.g. "Start temperature"; names the group and its buttons. */
  label: string;
  value: number;
  /** The value as shown, e.g. "78°F". */
  display: string;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (value: number) => void;
};

/** − value + in one row (the redesign's stepper), clamped to min..max. */
export function Stepper({ label, value, display, min, max, step, disabled, onChange }: Props) {
  return (
    <div role="group" aria-label={label} className="flex shrink-0 items-center gap-1">
      <Button
        variant="secondary"
        size="icon"
        className="rounded-[12px]"
        aria-label={`Decrease ${label}`}
        disabled={disabled === true || value <= min}
        onClick={() => {
          onChange(Math.max(min, value - step));
        }}
      >
        <Minus aria-hidden />
      </Button>
      <span
        aria-live="polite"
        className="min-w-12 text-center text-[17px] font-semibold tabular-nums"
      >
        {display}
      </span>
      <Button
        variant="secondary"
        size="icon"
        className="rounded-[12px]"
        aria-label={`Increase ${label}`}
        disabled={disabled === true || value >= max}
        onClick={() => {
          onChange(Math.min(max, value + step));
        }}
      >
        <Plus aria-hidden />
      </Button>
    </div>
  );
}
