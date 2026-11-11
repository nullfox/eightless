// The Device group's preference rows: temperature unit, time zone and LED brightness.
import { TEMPERATURE_FORMATS, TIME_ZONES, type Settings } from '@free-sleep/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { SELECT_CLASS, SettingRow } from './SettingsLayout.tsx';
import { useUpdateSettings } from './useSettings.ts';
import { useDeviceStatusOptions } from '@/lib/deviceStatus';

const FORMAT_LABEL = { celsius: '°C', fahrenheit: '°F' } as const;

/** Holds the dragged value locally and sends it to the hub when the drag ends. */
export function LedBrightnessRow() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const status = useQuery(useDeviceStatusOptions());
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
    <div className="flex min-h-18 flex-col justify-center gap-1 py-2">
      <div className="flex items-center justify-between">
        <Label id="led-brightness-label" className="text-[15px] font-normal">
          LED brightness
        </Label>
        <span className="text-muted-foreground text-[15px] tabular-nums">
          {value === 0 ? 'Off' : `${String(value)}%`}
        </span>
      </div>
      <Slider
        aria-labelledby="led-brightness-label"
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

export function TemperatureUnitRow({ settings }: { settings: Settings }) {
  const update = useUpdateSettings();
  const labelId = useId();
  return (
    <SettingRow label={<span id={labelId}>Temperature unit</span>}>
      <ToggleGroup
        type="single"
        spacing={0}
        aria-labelledby={labelId}
        className="w-auto shrink-0"
        value={settings.temperatureFormat}
        disabled={update.isPending}
        onValueChange={(value) => {
          const temperatureFormat = TEMPERATURE_FORMATS.find((format) => format === value);
          if (temperatureFormat) update.mutate({ temperatureFormat });
        }}
      >
        {TEMPERATURE_FORMATS.map((format) => (
          <ToggleGroupItem key={format} value={format} className="px-3.5 text-[13px]">
            {FORMAT_LABEL[format]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </SettingRow>
  );
}

export function TimeZoneRow({ settings }: { settings: Settings }) {
  const update = useUpdateSettings();
  const selectId = useId();
  return (
    <SettingRow label="Time zone" labelFor={selectId}>
      <select
        id={selectId}
        value={settings.timeZone}
        disabled={update.isPending}
        onChange={(event) => {
          const timeZone = TIME_ZONES.find((zone) => zone === event.target.value);
          if (timeZone) update.mutate({ timeZone });
        }}
        className={cn(SELECT_CLASS, 'max-w-[60%] text-white/80')}
      >
        {TIME_ZONES.map((zone) => (
          <option key={zone} value={zone}>
            {zone}
          </option>
        ))}
      </select>
    </SettingRow>
  );
}
