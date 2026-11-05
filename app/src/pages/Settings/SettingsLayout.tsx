// Building blocks shared by the settings sections: a titled card, a labelled switch row and a
// hint. Every interactive row is at least 44 px tall.
import type { ReactNode } from 'react';
import { useId } from 'react';
import { Info } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';

export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId}>
      <Card>
        <CardHeader>
          <CardTitle>
            <h2 id={titleId} className="text-base font-semibold">
              {title}
            </h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">{children}</CardContent>
      </Card>
    </section>
  );
}

export function SettingSwitch({
  label,
  checked,
  disabled,
  onCheckedChange,
  children,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
  children?: ReactNode;
}) {
  const switchId = useId();
  const descriptionId = useId();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex min-h-11 items-center justify-between gap-4">
        <Label htmlFor={switchId} className="min-h-11 flex-1">
          {label}
        </Label>
        <Switch
          id={switchId}
          checked={checked}
          disabled={disabled}
          onCheckedChange={onCheckedChange}
          aria-describedby={children ? descriptionId : undefined}
        />
      </div>
      {children && (
        <div id={descriptionId} className="text-muted-foreground text-sm">
          {children}
        </div>
      )}
    </div>
  );
}

/** A native select: the phone's own picker is the easiest to use one-handed in the dark. */
export function SelectField({
  label,
  value,
  options,
  disabled,
  invalid,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  disabled?: boolean;
  invalid?: boolean;
  onChange: (value: string) => void;
}) {
  const selectId = useId();
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={selectId}>{label}</Label>
      <select
        id={selectId}
        value={value}
        disabled={disabled}
        aria-invalid={invalid}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className="border-input dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:border-destructive min-h-11 w-full rounded-lg border bg-transparent px-3 text-base outline-none focus-visible:ring-3 disabled:opacity-50"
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

export function SettingsHint({ children }: { children: ReactNode }) {
  return (
    <div className="bg-muted text-muted-foreground flex gap-2 rounded-lg p-3 text-sm">
      <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div>{children}</div>
    </div>
  );
}
