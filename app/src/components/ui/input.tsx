import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { FOCUS_RING } from './focus.ts';

export function Input({ className, type = 'text', ...props }: ComponentProps<'input'>) {
  return (
    <input
      type={type}
      className={cn(
        'border-input placeholder:text-muted-foreground aria-invalid:border-destructive min-h-11 w-full min-w-0 rounded-lg border bg-transparent px-3 text-base disabled:opacity-50',
        FOCUS_RING,
        className,
      )}
      {...props}
    />
  );
}
