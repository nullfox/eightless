import type { ComponentProps } from 'react';
import { ToggleGroup as ToggleGroupPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';
import { FOCUS_RING } from './focus.ts';

const VARIANTS = {
  default: 'bg-transparent data-[state=on]:bg-accent data-[state=on]:text-accent-foreground',
  outline:
    'border border-border bg-background data-[state=on]:bg-accent data-[state=on]:text-accent-foreground',
} as const;

type Variant = keyof typeof VARIANTS;

/** A segmented control. `spacing={0}` joins the items into one bar. */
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
        spacing === 0 ? 'gap-0' : 'gap-1',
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
        'inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium group-data-[spacing=0]/toggles:rounded-none group-data-[spacing=0]/toggles:first:rounded-l-lg group-data-[spacing=0]/toggles:last:rounded-r-lg disabled:opacity-50 [&_svg]:size-4 group-data-[spacing=0]/toggles:[&+&]:border-l-0',
        FOCUS_RING,
        VARIANTS[variant],
        className,
      )}
      {...props}
    />
  );
}
