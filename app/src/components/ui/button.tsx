import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { FOCUS_RING } from './focus.ts';

const VARIANTS = {
  default: 'bg-primary text-primary-foreground active:bg-primary/85',
  secondary: 'bg-secondary text-secondary-foreground active:bg-secondary/80',
  outline: 'border border-border bg-background active:bg-accent',
  ghost: 'active:bg-accent',
  destructive: 'bg-destructive text-destructive-foreground active:bg-destructive/85',
  link: 'text-primary underline underline-offset-4',
} as const;

// Every size is at least 44 px tall: this is used one-handed in the dark.
const SIZES = {
  default: 'min-h-11 px-4',
  sm: 'min-h-11 px-3 text-sm',
  icon: 'size-11',
  'icon-sm': 'size-11',
} as const;

export type ButtonVariant = keyof typeof VARIANTS;

export function Button({
  variant = 'default',
  size = 'default',
  type = 'button',
  className,
  ...props
}: ComponentProps<'button'> & { variant?: ButtonVariant; size?: keyof typeof SIZES }) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
        FOCUS_RING,
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    />
  );
}
