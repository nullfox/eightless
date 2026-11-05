import { CalendarClock, ChartLine, Gauge, Settings, Thermometer } from 'lucide-react';
import { NavLink, Outlet } from 'react-router';
import { cn } from '@/lib/utils';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { HealthBanner } from './HealthBanner.tsx';
import { TokenPrompt } from './TokenPrompt.tsx';

const NAV = [
  { to: '/', label: 'Control', icon: Thermometer },
  { to: '/schedules', label: 'Schedule', icon: CalendarClock },
  { to: '/data', label: 'Data', icon: ChartLine },
  { to: '/settings', label: 'Settings', icon: Settings },
  { to: '/status', label: 'Status', icon: Gauge },
] as const;

/** Phone-first layout: content on top, a bottom tab bar within thumb reach, safe-area aware. */
export function AppShell() {
  return (
    <div className="bg-background text-foreground flex min-h-dvh flex-col">
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-28">
        <HealthBanner />
        <ErrorBoundary label="This page">
          <Outlet />
        </ErrorBoundary>
      </main>
      <nav
        aria-label="Main"
        className="bg-background/95 fixed inset-x-0 bottom-0 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur"
      >
        <ul className="mx-auto grid max-w-2xl grid-cols-5">
          {NAV.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  cn(
                    'text-muted-foreground focus-visible:outline-ring flex min-h-14 flex-col items-center justify-center gap-1 text-xs focus-visible:outline-2',
                    isActive && 'text-foreground',
                  )
                }
              >
                <Icon aria-hidden className="size-5" />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <TokenPrompt />
    </div>
  );
}
