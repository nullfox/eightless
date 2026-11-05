import { TEMPERATURE_F, type DailySchedule, type TemperatureFormat } from '@free-sleep/shared';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { formatTemperature, temperatureColor } from '@/lib/temperature';
import type { EditDay } from './dayEdit.ts';

type Props = {
  schedule: DailySchedule;
  edit: EditDay;
  format: TemperatureFormat;
  /** Why the power times cannot be saved, if they cannot. */
  issue: string | undefined;
};

export function PowerSection({ schedule, edit, format, issue }: Props) {
  const { power } = schedule;
  const setPower = (patch: Partial<DailySchedule['power']>) => {
    edit((day) => ({ ...day, power: { ...day.power, ...patch } }));
  };

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex min-h-11 items-center justify-between gap-4">
          <Label htmlFor="power-enabled" className="text-base">
            Power schedule
          </Label>
          <Switch
            id="power-enabled"
            checked={power.enabled}
            onCheckedChange={(enabled) => {
              setPower({ enabled });
            }}
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="grid gap-2">
            <Label htmlFor="power-on">Power on</Label>
            <Input
              id="power-on"
              type="time"
              className="min-h-11"
              value={power.on}
              onChange={(event) => {
                setPower({ on: event.target.value });
              }}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="power-off">Power off</Label>
            <Input
              id="power-off"
              type="time"
              className="min-h-11"
              value={power.off}
              aria-invalid={issue !== undefined}
              aria-describedby={issue === undefined ? undefined : 'power-issue'}
              onChange={(event) => {
                setPower({ off: event.target.value });
              }}
            />
          </div>
        </div>
        {issue !== undefined && (
          <p id="power-issue" className="text-destructive text-sm">
            {issue}
          </p>
        )}
        <div className="grid gap-1">
          <Label htmlFor="power-temperature">
            Power-on temperature {formatTemperature(power.onTemperature, format)}
          </Label>
          <input
            id="power-temperature"
            type="range"
            className="h-11 w-full disabled:opacity-50"
            style={{ accentColor: temperatureColor(power.onTemperature) }}
            min={TEMPERATURE_F.min}
            max={TEMPERATURE_F.max}
            step={1}
            value={power.onTemperature}
            aria-valuetext={formatTemperature(power.onTemperature, format)}
            disabled={!power.enabled}
            onChange={(event) => {
              setPower({ onTemperature: Number(event.target.value) });
            }}
          />
        </div>
      </CardContent>
    </Card>
  );
}
