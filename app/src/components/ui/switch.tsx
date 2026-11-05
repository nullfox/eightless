import type { ComponentProps } from 'react';
import { Switch as SwitchPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';
import { FOCUS_RING } from './focus.ts';

/** On/off. The track is small; an invisible margin makes the touch target 44 px. */
export function Switch({ className, ...props }: ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        'bg-input data-[state=checked]:bg-primary relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-transparent transition-colors after:absolute after:-inset-2.5 disabled:opacity-50',
        FOCUS_RING,
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="bg-background pointer-events-none block size-5 rounded-full shadow transition-transform data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0.5" />
    </SwitchPrimitive.Root>
  );
}
