import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Moon, SlidersHorizontal, Thermometer } from 'lucide-react';
import { NavLink, Outlet } from 'react-router';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { HealthBanner } from './HealthBanner.tsx';
import { Logo } from './Logo.tsx';
import { Splash } from './Splash.tsx';
import { TokenPrompt } from './TokenPrompt.tsx';

const NAV = [
  { to: '/', label: 'Temperature', icon: Thermometer },
  { to: '/schedules', label: 'Schedule', icon: CalendarDays },
  { to: '/sleep', label: 'Sleep', icon: Moon },
  { to: '/settings', label: 'Settings', icon: SlidersHorizontal },
] as const;

/** Sidebar footer: whether the Pod is answering (the same status query every page uses). */
function PodConnection() {
  const trpc = useTRPC();
  const status = useQuery(trpc.device.status.queryOptions());
  const [label, dot] = status.isError
    ? ['Pod not answering', 'bg-destructive']
    : status.isSuccess
      ? ['Pod connected', 'bg-success']
      : ['Connecting to Pod', 'bg-white/40'];
  return (
    <p className="mt-auto flex items-center gap-2 px-3.5 text-[13px] text-white/70">
      <span aria-hidden className={cn('size-1.75 rounded-full', dot)} />
      {label}
    </p>
  );
}

/**
 * Phone first: content with a four-tab bar at the bottom. From 900 px wide, a sidebar with the
 * logo replaces the tab bar (the redesign's desktop layout). The root has no background of its
 * own (html has it), so a page can paint a full-screen tint behind itself (Temperature does).
 */
export function AppShell() {
  return (
    <div className="text-foreground flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-61 shrink-0 flex-col gap-1.5 bg-black/20 px-4 py-7 min-[900px]:flex">
        <Logo className="px-2.5 pb-7" />
        <nav aria-label="Main" className="flex flex-col gap-1.5">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cn(
                  'focus-visible:outline-ring flex h-11.5 items-center gap-3 rounded-[14px] px-3.5 text-[15px] font-medium text-white/60 focus-visible:outline-2',
                  isActive && 'bg-white/12 text-white',
                )
              }
            >
              <Icon aria-hidden className="size-5.5" />
              {label}
            </NavLink>
          ))}
        </nav>
        <PodConnection />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-28 min-[900px]:max-w-4xl min-[900px]:px-10 min-[900px]:pt-10 min-[900px]:pb-10">
          <HealthBanner />
          <ErrorBoundary label="This page">
            <Outlet />
          </ErrorBoundary>
        </main>
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 bg-black/30 pb-[env(safe-area-inset-bottom)] backdrop-blur-md min-[900px]:hidden"
        >
          <ul className="mx-auto grid max-w-2xl grid-cols-4">
            {NAV.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={to === '/'}
                  className={({ isActive }) =>
                    cn(
                      'focus-visible:outline-ring flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold text-white/60 focus-visible:outline-2',
                      isActive && 'text-white',
                    )
                  }
                >
                  <Icon aria-hidden className="size-6" />
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <TokenPrompt />
      <Splash />
    </div>
  );
}
