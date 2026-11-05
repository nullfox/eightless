import type { Side } from '@free-sleep/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { LoaderCircle, Power, Search } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useTRPC } from '@/lib/trpc';
import { useSetSide } from './useDeviceStatus.ts';

// After a manual power-off the page offers a sleep analysis for a short while (as before).
type Analysis = 'hidden' | 'offered' | 'started';
const OFFER_MS = 20_000;
const NOTICE_MS = 120_000;

export function PowerButton({ side, isOn }: { side: Side; isOn: boolean }) {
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

  const toggle = () => {
    setSide.mutate({ side, isOn: !isOn });
    if (isOn) {
      setAnalysis('offered');
      hideAfter('offered', OFFER_MS);
    } else {
      setAnalysis('hidden');
    }
  };
  const analyze = () => {
    runJob.mutate({ job: 'analyzeSleep', side });
    setAnalysis('started');
    hideAfter('started', NOTICE_MS);
  };

  return (
    <div className="flex flex-col gap-3">
      <Button
        variant={isOn ? 'outline' : 'default'}
        className="min-h-12 w-full text-base"
        disabled={setSide.isPending}
        onClick={toggle}
      >
        <Power aria-hidden />
        {isOn ? 'Turn off' : 'Turn on'}
      </Button>
      {analysis === 'offered' && services.data?.biometrics.enabled === true && (
        <Button variant="secondary" className="min-h-11 w-full" onClick={analyze}>
          <Search aria-hidden />
          Analyze sleep
        </Button>
      )}
      {analysis === 'started' && (
        <Alert>
          <LoaderCircle aria-hidden className="motion-safe:animate-spin" />
          <AlertDescription>Analyzing sleep, results will appear in the Data tab.</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
