import type { Side } from '@free-sleep/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { LoaderCircle, Power, Search } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FOCUS_RING } from '@/components/ui/focus';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useSetSide } from './useDeviceStatus.ts';

// After a manual power-off the page offers a sleep analysis for a short while (as before).
type Analysis = 'hidden' | 'offered' | 'started';
const OFFER_MS = 20_000;
const NOTICE_MS = 120_000;

export type PowerToggle = ReturnType<typeof usePowerToggle>;

/**
 * Turning one side on or off, and the sleep-analysis offer that follows a power-off. The button
 * sits in the header and the offer below the controls, so they share this state.
 */
export function usePowerToggle(side: Side, isOn: boolean) {
  const trpc = useTRPC();
  const setSide = useSetSide();
  const services = useQuery(trpc.services.get.queryOptions());
  const runJob = useMutation(
    trpc.jobs.run.mutationOptions({
      onError: (error) => {
        toast.error(`Sleep analysis did not start: ${error.message}`);
      },
    }),
  );
  const [analysis, setAnalysis] = useState<Analysis>('hidden');
  const hideAfter = (shown: Analysis, delay: number) => {
    setTimeout(() => {
      setAnalysis((current) => (current === shown ? 'hidden' : current));
    }, delay);
  };

  return {
    isOn,
    pending: setSide.isPending,
    analysis:
      analysis === 'offered' && services.data?.biometrics.enabled !== true ? 'hidden' : analysis,
    toggle: () => {
      setSide.mutate({ side, isOn: !isOn });
      if (isOn) {
        setAnalysis('offered');
        hideAfter('offered', OFFER_MS);
      } else {
        setAnalysis('hidden');
      }
    },
    analyze: () => {
      runJob.mutate({ job: 'analyzeSleep', side });
      setAnalysis('started');
      hideAfter('started', NOTICE_MS);
    },
  };
}

/** The round power button; its name is "Turn on" or "Turn off". */
export function PowerButton({ power }: { power: PowerToggle }) {
  return (
    <button
      type="button"
      className={cn(
        'flex size-13 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-50',
        power.isOn ? 'bg-white text-[#111111]' : 'bg-white/12 text-white',
        FOCUS_RING,
      )}
      disabled={power.pending}
      onClick={power.toggle}
    >
      <Power aria-hidden className="size-6" />
      <span className="sr-only">{power.isOn ? 'Turn off' : 'Turn on'}</span>
    </button>
  );
}

/** "Analyze sleep" for a while after turning off (biometrics on), then its progress note. */
export function SleepAnalysisNotice({ power }: { power: PowerToggle }) {
  if (power.analysis === 'offered')
    return (
      <Button variant="secondary" className="min-h-12 w-full" onClick={power.analyze}>
        <Search aria-hidden />
        Analyze sleep
      </Button>
    );
  if (power.analysis === 'started')
    return (
      <Alert>
        <LoaderCircle aria-hidden className="motion-safe:animate-spin" />
        <AlertDescription>Analyzing sleep, results will appear in the Sleep tab.</AlertDescription>
      </Alert>
    );
  return null;
}
