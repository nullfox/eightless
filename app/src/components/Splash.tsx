// The launch screen from the redesign: the logo while the app first reaches the Pod. Shown once
// per browser session, at least MIN_MS, fading once the Pod answers (or after MAX_MS regardless).
// Tapping it skips it.
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { LogoMark } from './Logo.tsx';

export const SPLASH_SEEN_KEY = 'eightless.splashSeen';
const MIN_MS = 1300;
const MAX_MS = 4000;
const CONNECTED_HOLD_MS = 700;
const FADE_MS = 500;

function seenThisSession(): boolean {
  try {
    return sessionStorage.getItem(SPLASH_SEEN_KEY) !== null;
  } catch {
    return true;
  }
}

function markSeen(): void {
  try {
    sessionStorage.setItem(SPLASH_SEEN_KEY, '1');
  } catch {
    // Without storage the splash shows again on the next load; harmless.
  }
}

export function Splash() {
  const trpc = useTRPC();
  const status = useQuery(trpc.device.status.queryOptions());
  const [shown, setShown] = useState(() => !seenThisSession());
  const [minimumPassed, setMinimumPassed] = useState(false);
  const [fading, setFading] = useState(false);
  const connected = status.isSuccess;

  useEffect(() => {
    if (!shown) return;
    markSeen();
    const minimum = setTimeout(() => {
      setMinimumPassed(true);
    }, MIN_MS);
    const giveUp = setTimeout(() => {
      setFading(true);
    }, MAX_MS);
    return () => {
      clearTimeout(minimum);
      clearTimeout(giveUp);
    };
  }, [shown]);

  const ready = minimumPassed && connected;
  useEffect(() => {
    if (!ready) return;
    const hold = setTimeout(() => {
      setFading(true);
    }, CONNECTED_HOLD_MS);
    return () => {
      clearTimeout(hold);
    };
  }, [ready]);

  useEffect(() => {
    if (!fading) return;
    const gone = setTimeout(() => {
      setShown(false);
    }, FADE_MS);
    return () => {
      clearTimeout(gone);
    };
  }, [fading]);

  if (!shown) return null;
  return (
    <button
      type="button"
      aria-label="Skip intro"
      data-testid="splash"
      onClick={() => {
        setShown(false);
      }}
      className={cn(
        'fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center gap-5.5 overflow-hidden bg-[#0b0b0c] transition-opacity duration-500',
        fading && 'opacity-0',
      )}
    >
      <span
        aria-hidden
        className="absolute top-1/2 left-1/2 -mt-57.5 -ml-65 size-75 rounded-full bg-[oklch(0.55_0.14_245)] opacity-35 blur-[90px]"
      />
      <span
        aria-hidden
        className="absolute top-1/2 left-1/2 -mt-17.5 -ml-10 size-75 rounded-full bg-[oklch(0.55_0.14_32)] opacity-30 blur-[90px]"
      />
      <LogoMark className="relative h-26 w-21" strokeWidth={3.4} />
      <span className="relative flex flex-col items-center gap-2">
        <span className="text-[40px] leading-none font-semibold tracking-[-0.045em]">
          eightless
        </span>
        <span className="text-[15px] text-white/70">Free, local control for your Pod</span>
      </span>
      <span
        role="status"
        className="absolute bottom-[max(3rem,env(safe-area-inset-bottom))] flex items-center gap-2 font-mono text-xs tracking-[0.08em] text-white/60 uppercase"
      >
        <span
          aria-hidden
          className={cn(
            'size-1.5 rounded-full transition-colors duration-300',
            ready ? 'bg-success' : 'bg-white/40',
          )}
        />
        {ready ? 'Connected' : 'Connecting to Pod'}
      </span>
    </button>
  );
}
