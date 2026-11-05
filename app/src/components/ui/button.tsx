import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { FOCUS_RING } from './focus.ts';

const VARIANTS = {
  default: 'bg-primary text-primary-foreground active:bg-primary/85',
  secondary: 'bg-secondary text-secondary-foreground active:bg-white/18',
  outline: 'border border-white/22 bg-transparent active:bg-white/8',
  ghost: 'hover:bg-white/8 active:bg-white/12',
  destructive: 'bg-destructive text-destructive-foreground active:bg-destructive/85',
  link: 'text-primary underline underline-offset-4',
} as const;

// Every size is at least 44 px tall: this is used one-handed in the dark.
const SIZES = {
  default: 'min-h-11 px-5',
  sm: 'min-h-11 px-4 text-sm',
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
        'inline-flex shrink-0 items-center justify-center gap-2 rounded-full text-[15px] font-semibold whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-5 [&_svg]:shrink-0',
        FOCUS_RING,
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    />
  );
}
