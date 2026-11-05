import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

const VARIANTS = {
  default: 'bg-card text-card-foreground',
  destructive: 'bg-destructive/12 text-foreground [&>svg]:text-destructive',
} as const;

export function Alert({
  variant = 'default',
  className,
  ...props
}: ComponentProps<'div'> & { variant?: keyof typeof VARIANTS }) {
  return (
    <div
      role="alert"
      className={cn(
        'grid grid-cols-[auto_1fr] items-start gap-x-3 gap-y-1 rounded-[18px] px-4 py-3.5 text-sm [&>:not(svg)]:col-start-2 [&>svg]:mt-0.5 [&>svg]:size-4',
        VARIANTS[variant],
        className,
      )}
      {...props}
    />
  );
}

export function AlertTitle({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('font-medium', className)} {...props} />;
}

export function AlertDescription({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div className={cn('text-muted-foreground [&_p]:leading-relaxed', className)} {...props} />
  );
}
