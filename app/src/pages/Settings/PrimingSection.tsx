import { TIME_PATTERN, type Settings } from '@free-sleep/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useTRPC } from '@/lib/trpc';
import { SettingSwitch, SettingsHint, SettingsSection } from './SettingsLayout.tsx';
import { useUpdateSettings } from './useSettings.ts';

function PrimeNow() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const status = useQuery(trpc.device.status.queryOptions());
  const prime = useMutation(
    trpc.device.prime.mutationOptions({
      onError: (error) => {
        toast.error(`Priming did not start: ${error.message}`);
      },
      onSettled: () => queryClient.invalidateQueries({ queryKey: trpc.device.status.queryKey() }),
    }),
  );

  if (status.data?.isPriming) {
    return (
      <Alert>
        <AlertDescription>The Pod is priming now.</AlertDescription>
      </Alert>
    );
  }
  return (
    <Button
      className="min-h-11 w-full"
      disabled={prime.isPending || status.data === undefined}
      onClick={() => {
        prime.mutate();
      }}
    >
      Prime now
    </Button>
  );
}

export function PrimingSection({ settings }: { settings: Settings }) {
  const update = useUpdateSettings();
  const timeId = useId();
  const [draftTime, setDraftTime] = useState<string | undefined>(undefined);
  const { enabled, time } = settings.primePodDaily;

  const commitTime = () => {
    setDraftTime(undefined);
    if (draftTime !== undefined && TIME_PATTERN.test(draftTime) && draftTime !== time) {
      update.mutate({ primePodDaily: { time: draftTime } });
    }
  };

  return (
    <SettingsSection title="Priming">
      <SettingSwitch
        label="Prime daily"
        checked={enabled}
        disabled={update.isPending}
        onCheckedChange={(checked) => {
          update.mutate({ primePodDaily: { enabled: checked } });
        }}
      />
      <div className="flex flex-col gap-2">
        <Label htmlFor={timeId}>Prime time</Label>
        <Input
          id={timeId}
          type="time"
          className="min-h-11"
          value={draftTime ?? time}
          disabled={update.isPending || !enabled}
          onChange={(event) => {
            setDraftTime(event.target.value);
          }}
          onBlur={commitTime}
        />
      </div>
      <PrimeNow />
      <SettingsHint>
        Regular priming helps prevent air bubbles and ensures even cooling and heating. Schedule
        priming for a time when you are not on the bed.
      </SettingsHint>
    </SettingsSection>
  );
}
