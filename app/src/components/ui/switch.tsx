import type { ComponentProps } from 'react';
import { Switch as SwitchPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';
import { FOCUS_RING } from './focus.ts';

/** On/off: a white track when on (the redesign's). An invisible margin makes the target 44 px. */
export function Switch({ className, ...props }: ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        'data-[state=checked]:bg-primary relative inline-flex h-7.5 w-12.5 shrink-0 items-center rounded-full bg-white/16 transition-colors after:absolute after:-inset-1.5 disabled:opacity-50',
        FOCUS_RING,
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="pointer-events-none block size-6 rounded-full bg-white transition-transform data-[state=checked]:translate-x-5.5 data-[state=checked]:bg-[#111111] data-[state=unchecked]:translate-x-0.75" />
    </SwitchPrimitive.Root>
  );
}
