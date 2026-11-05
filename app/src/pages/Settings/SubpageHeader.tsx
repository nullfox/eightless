import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { FOCUS_RING } from '@/components/ui/focus';
import { cn } from '@/lib/utils';

/** The top of a page inside Settings (Status, Logs): a link back to Settings, then the title. */
export function SubpageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="flex flex-col gap-4">
      <Link
        to="/settings"
        className={cn(
          'flex min-h-11 items-center gap-0.5 self-start rounded-full pr-3 text-[15px] font-medium text-white/80',
          FOCUS_RING,
        )}
      >
        <ChevronLeft aria-hidden className="size-5.5" />
        Settings
      </Link>
      <div className="flex flex-col gap-1">
        <h1 className="text-[30px] font-semibold tracking-[-0.03em]">{title}</h1>
        {children}
      </div>
    </header>
  );
}
