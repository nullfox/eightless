import type { ComponentProps } from 'react';
import { ToggleGroup as ToggleGroupPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';
import { FOCUS_RING } from './focus.ts';

// Selected is a white pill with dark text (the redesign's segmented controls).
const VARIANTS = {
  default:
    'bg-white/8 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground group-data-[spacing=0]/toggles:bg-transparent group-data-[spacing=0]/toggles:data-[state=on]:bg-primary',
  outline:
    'border border-white/22 data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground group-data-[spacing=0]/toggles:border-0',
} as const;

type Variant = keyof typeof VARIANTS;

/** A segmented control. `spacing={0}` joins the items into one pill bar; 1 keeps them apart. */
export function ToggleGroup({
  className,
  variant = 'default',
  spacing = 1,
  ...props
}: ComponentProps<typeof ToggleGroupPrimitive.Root> & { variant?: Variant; spacing?: 0 | 1 }) {
  return (
    <ToggleGroupPrimitive.Root
      data-variant={variant}
      data-spacing={spacing}
      className={cn(
        'group/toggles flex w-full items-stretch',
        spacing === 0 ? 'gap-1 rounded-full bg-white/8 p-1' : 'gap-2',
        className,
      )}
      {...props}
    />
  );
}

export function ToggleGroupItem({
  className,
  variant = 'outline',
  ...props
}: ComponentProps<typeof ToggleGroupPrimitive.Item> & { variant?: Variant }) {
  return (
    <ToggleGroupPrimitive.Item
      className={cn(
        'inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full px-4 text-[15px] font-semibold transition-colors disabled:opacity-50 [&_svg]:size-4',
        FOCUS_RING,
        VARIANTS[variant],
        className,
      )}
      {...props}
    />
  );
}
