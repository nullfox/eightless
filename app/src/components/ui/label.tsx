import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/** Callers pass htmlFor (or wrap the control), so the lint rule cannot see the association here. */
export function Label({ className, ...props }: ComponentProps<'label'>) {
  const classes = cn('text-sm font-medium leading-none select-none', className);
  // eslint-disable-next-line jsx-a11y-x/label-has-associated-control
  return <label className={classes} {...props} />;
}
