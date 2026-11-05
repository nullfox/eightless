// Building blocks for the Settings page (the redesign's grouped list): a group with a mono
// uppercase heading and a rounded card of rows, a row with a label (and hint) on the left and its
// control on the right, a switch row, a native select and a longer hint. Every interactive row is
// at least 44 px tall.
import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { useId } from 'react';
import { Link } from 'react-router';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { FOCUS_RING } from '@/components/ui/focus';
import { cn } from '@/lib/utils';

export function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2">
      <h2
        id={titleId}
        className="text-muted-foreground pl-1 font-mono text-[11px] tracking-[0.12em] uppercase"
      >
        {title}
      </h2>
      <div className="bg-card flex flex-col divide-y divide-white/8 rounded-[22px] px-4.5">
        {children}
      </div>
    </section>
  );
}

/** Label and optional hint on the left, the control on the right. */
export function SettingRow({
  label,
  hint,
  labelFor,
  hintId,
  children,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  /** The id of the control the label names, when it is a form control. */
  labelFor?: string;
  /** Set when the control points at the hint with aria-describedby. */
  hintId?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex min-h-14 items-center gap-3 py-2.5', className)}>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {labelFor === undefined ? (
          <span className="text-[15px]">{label}</span>
        ) : (
          <Label htmlFor={labelFor} className="text-[15px] leading-snug font-normal">
            {label}
          </Label>
        )}
        {hint !== undefined && (
          <span id={hintId} className="text-muted-foreground text-xs">
            {hint}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

export function SettingSwitch({
  label,
  hint,
  checked,
  disabled,
  onCheckedChange,
}: {
  label: string;
  hint?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const switchId = useId();
  const hintId = useId();
  return (
    <SettingRow label={label} hint={hint} labelFor={switchId} hintId={hintId}>
      <Switch
        id={switchId}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
        aria-describedby={hint === undefined ? undefined : hintId}
      />
    </SettingRow>
  );
}

/** A native select's look: the phone's own picker is the easiest to use one-handed in the dark. */
// 16 px text: iOS Safari zooms into any smaller field when it gets focus.
export const SELECT_CLASS = cn(
  'min-h-11 rounded-[10px] border-0 bg-white/8 px-3 text-base [color-scheme:dark] disabled:opacity-50',
  FOCUS_RING,
);

/** A native select with its label above it (used inside the tap gesture settings). */
export function SelectField({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const selectId = useId();
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={selectId} className="text-muted-foreground text-xs font-normal">
        {label}
      </Label>
      <select
        id={selectId}
        value={value}
        disabled={disabled}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className={cn(SELECT_CLASS, 'w-full')}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** A whole row that opens another page or a dialog, with a chevron at the end. */
export const NAV_ROW_CLASS = cn(
  'flex min-h-14 w-full items-center gap-3 rounded-lg text-left text-[15px]',
  FOCUS_RING,
);

export function NavRowChevron() {
  return <ChevronRight aria-hidden className="size-5 shrink-0 opacity-50" />;
}

/** A row linking to a page inside Settings; `children` sit before the chevron. */
export function LinkRow({
  to,
  label,
  children,
}: {
  to: string;
  label: string;
  children?: ReactNode;
}) {
  return (
    <Link to={to} className={NAV_ROW_CLASS}>
      <span className="flex-1">{label}</span>
      {children}
      <NavRowChevron />
    </Link>
  );
}

/** A longer explanation at the foot of a group. */
export function SettingsHint({ children }: { children: ReactNode }) {
  return <div className="text-muted-foreground py-3.5 text-xs leading-relaxed">{children}</div>;
}
