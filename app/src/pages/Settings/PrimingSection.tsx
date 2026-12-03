import { TIME_PATTERN, type Settings } from '@free-sleep/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { Droplet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useTRPC } from '@/lib/trpc';
import { SettingRow, SettingSwitch, SettingsGroup, SettingsHint } from './SettingsLayout.tsx';
import { useUpdateSettings } from './useSettings.ts';
import { useDeviceStatusOptions } from '@/lib/deviceStatus';

function PrimeNow() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const status = useQuery(useDeviceStatusOptions());
  const prime = useMutation(
    trpc.device.prime.mutationOptions({
      onError: (error) => {
        toast.error(`Priming did not start: ${error.message}`);
      },
      onSettled: () => queryClient.invalidateQueries({ queryKey: trpc.device.status.queryKey() }),
    }),
  );

  return (
    <div className="py-3">
      {status.data?.isPriming ? (
        <p role="status" className="flex min-h-11.5 items-center justify-center gap-1.5 text-sm">
          <Droplet aria-hidden className="size-4.5" />
          The Pod is priming now.
        </p>
      ) : (
        <Button
          variant="secondary"
          className="min-h-11.5 w-full text-sm"
          disabled={prime.isPending || status.data === undefined}
          onClick={() => {
            prime.mutate();
          }}
        >
          <Droplet aria-hidden />
          Prime now
        </Button>
      )}
    </div>
  );
}

export function PrimingSection({ settings }: { settings: Settings }) {
  const update = useUpdateSettings();
  const timeId = useId();
  const timeHintId = useId();
  const [draftTime, setDraftTime] = useState<string | undefined>(undefined);
  const { enabled, time } = settings.primePodDaily;

  const commitTime = () => {
    setDraftTime(undefined);
    if (draftTime !== undefined && TIME_PATTERN.test(draftTime) && draftTime !== time) {
      update.mutate({ primePodDaily: { time: draftTime } });
    }
  };

  return (
    <SettingsGroup title="Priming">
      <SettingSwitch
        label="Prime daily"
        hint="Pick a time you're not in bed"
        checked={enabled}
        disabled={update.isPending}
        onCheckedChange={(checked) => {
          update.mutate({ primePodDaily: { enabled: checked } });
        }}
      />
      {/* Calibration runs at this time with priming off too, so the time stays editable. */}
      <SettingRow
        label="Daily time"
        hint="Priming, if on, and sensor calibration"
        labelFor={timeId}
        hintId={timeHintId}
      >
        <Input
          id={timeId}
          type="time"
          aria-describedby={timeHintId}
          className="w-auto rounded-[10px] bg-white/8 px-2.5 text-base [color-scheme:dark]"
          value={draftTime ?? time}
          disabled={update.isPending}
          onChange={(event) => {
            setDraftTime(event.target.value);
          }}
          onBlur={commitTime}
        />
      </SettingRow>
      <PrimeNow />
      <SettingsHint>
        Regular priming helps prevent air bubbles and ensures even cooling and heating. With
        biometrics on, the sensors also calibrate at this time every day, reading the empty bed in
        the hours before it. Pick a time when you are not on the bed.
      </SettingsHint>
    </SettingsGroup>
  );
}
