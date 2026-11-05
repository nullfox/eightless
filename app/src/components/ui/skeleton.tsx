import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      aria-hidden
      className={cn('rounded-[22px] bg-white/6 motion-safe:animate-pulse', className)}
      {...props}
    />
  );
}
