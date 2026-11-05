import { TEMPERATURE_FORMATS, TIME_ZONES, type Settings } from '@free-sleep/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useTRPC } from '@/lib/trpc';
import { SelectField, SettingsSection } from './SettingsLayout.tsx';
import { useUpdateSettings } from './useSettings.ts';

const TIME_ZONE_OPTIONS = TIME_ZONES.map((zone) => ({ value: zone, label: zone }));
const FORMAT_LABEL = { celsius: 'Celsius', fahrenheit: 'Fahrenheit' } as const;

/** Holds the dragged value locally and sends it to the hub when the drag ends. */
function LedBrightness() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const status = useQuery(trpc.device.status.queryOptions());
  const [dragged, setDragged] = useState<number | undefined>(undefined);
  const save = useMutation(
    trpc.device.setHubSettings.mutationOptions({
      onError: (error) => {
        toast.error(`LED brightness not saved: ${error.message}`);
      },
      onSettled: async () => {
        await queryClient.invalidateQueries({ queryKey: trpc.device.status.queryKey() });
        setDragged(undefined);
      },
    }),
  );
  const current = status.data?.settings.ledBrightness;
  if (current === undefined) return null;
  const value = dragged ?? current;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <Label id="led-brightness-label">LED brightness</Label>
        <span className="text-muted-foreground text-sm tabular-nums">
          {value === 0 ? 'Off' : `${String(value)}%`}
        </span>
      </div>
      <Slider
        aria-labelledby="led-brightness-label"
        className="min-h-11"
        min={0}
        max={100}
        step={1}
        value={[value]}
        disabled={save.isPending}
        onValueChange={([next]) => {
          setDragged(next);
        }}
        onValueCommit={([next]) => {
          if (next !== undefined) save.mutate({ ledBrightness: next });
        }}
      />
    </div>
  );
}

export function DeviceSettingsSection({ settings }: { settings: Settings }) {
  const update = useUpdateSettings();
  return (
    <SettingsSection title="Device settings">
      <SelectField
        label="Time zone"
        value={settings.timeZone}
        options={TIME_ZONE_OPTIONS}
        disabled={update.isPending}
        onChange={(value) => {
          const timeZone = TIME_ZONES.find((zone) => zone === value);
          if (timeZone) update.mutate({ timeZone });
        }}
      />
      <div className="flex flex-col gap-2">
        <Label id="temperature-format-label">Temperature format</Label>
        <ToggleGroup
          type="single"
          variant="outline"
          spacing={0}
          aria-labelledby="temperature-format-label"
          className="w-full"
          value={settings.temperatureFormat}
          disabled={update.isPending}
          onValueChange={(value) => {
            const temperatureFormat = TEMPERATURE_FORMATS.find((format) => format === value);
            if (temperatureFormat) update.mutate({ temperatureFormat });
          }}
        >
          {TEMPERATURE_FORMATS.map((format) => (
            <ToggleGroupItem key={format} value={format} className="min-h-11 flex-1">
              {FORMAT_LABEL[format]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <LedBrightness />
    </SettingsSection>
  );
}
