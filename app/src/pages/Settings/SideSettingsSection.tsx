import type { Settings, Side, SideSettings } from '@free-sleep/shared';
import { useId, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SettingSwitch, SettingsHint, SettingsSection } from './SettingsLayout.tsx';
import { TapSettings } from './TapSettings.tsx';
import { useUpdateSettings } from './useSettings.ts';

const SIDE_TITLE: Record<Side, string> = { left: 'Left side', right: 'Right side' };

/** The name is edited locally and saved when the field loses focus, if it changed. */
function SideCard({ side, sideSettings }: { side: Side; sideSettings: SideSettings }) {
  const update = useUpdateSettings();
  const nameId = useId();
  const [draftName, setDraftName] = useState<string | undefined>(undefined);
  const save = (sideUpdate: { name?: string; awayMode?: boolean }) => {
    update.mutate(side === 'left' ? { left: sideUpdate } : { right: sideUpdate });
  };

  const commitName = () => {
    const name = draftName?.trim();
    setDraftName(undefined);
    if (name && name !== sideSettings.name) save({ name });
  };

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3">
      <h3 className="font-medium">{SIDE_TITLE[side]}</h3>
      <div className="flex flex-col gap-2">
        <Label htmlFor={nameId}>Side name</Label>
        <Input
          id={nameId}
          className="min-h-11"
          maxLength={20}
          value={draftName ?? sideSettings.name}
          disabled={update.isPending}
          onChange={(event) => {
            setDraftName(event.target.value);
          }}
          onBlur={commitName}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
        />
      </div>
      <SettingSwitch
        label="Away mode"
        checked={sideSettings.awayMode}
        disabled={update.isPending}
        onCheckedChange={(awayMode) => {
          save({ awayMode });
        }}
      />
      <TapSettings side={side} sideSettings={sideSettings} />
    </div>
  );
}

export function SideSettingsSection({ settings }: { settings: Settings }) {
  return (
    <SettingsSection title="Side settings">
      <div className="grid gap-4 sm:grid-cols-2">
        <SideCard side="left" sideSettings={settings.left} />
        <SideCard side="right" sideSettings={settings.right} />
      </div>
      <SettingsHint>
        Away mode disables schedules and temperature control for one side. That side will mirror any
        temperature or schedule changes from the active side. If both sides are in away mode, no
        schedules will apply.
      </SettingsHint>
    </SettingsSection>
  );
}
