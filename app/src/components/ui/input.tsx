import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { FOCUS_RING } from './focus.ts';

/** Text is 16 px or more: iOS Safari zooms into any smaller field when it gets focus. */
export function Input({ className, type = 'text', ...props }: ComponentProps<'input'>) {
  return (
    <input
      type={type}
      className={cn(
        'placeholder:text-muted-foreground aria-invalid:ring-destructive min-h-11 w-full min-w-0 rounded-xl border-0 bg-white/10 px-4 text-base disabled:opacity-50 aria-invalid:ring-2',
        FOCUS_RING,
        className,
      )}
      {...props}
    />
  );
}
