import { SIDES, type Settings, type Side, type SideSettings } from '@free-sleep/shared';
import { useId, useState } from 'react';
import { Input } from '@/components/ui/input';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useSelectedSide } from '@/state/useSelectedSide';
import { SettingRow, SettingSwitch, SettingsGroup, SettingsHint } from './SettingsLayout.tsx';
import { TapSettings } from './TapSettings.tsx';
import { useUpdateSettings } from './useSettings.ts';

const SIDE_TITLE: Record<Side, string> = { left: 'Left side', right: 'Right side' };
const LEFT_TO_RIGHT: readonly Side[] = ['left', 'right'];

/** The Pod's "my side": saved for every browser, and this browser switches to it now. */
function MySide({ settings }: { settings: Settings }) {
  const update = useUpdateSettings();
  const { setSide } = useSelectedSide();
  const labelId = useId();
  return (
    <SettingRow
      label={<span id={labelId}>My side of the bed</span>}
      hint="The app opens to this side"
    >
      <ToggleGroup
        type="single"
        spacing={0}
        aria-labelledby={labelId}
        className="w-auto shrink-0"
        value={settings.mySide}
        disabled={update.isPending}
        onValueChange={(value) => {
          const mySide = SIDES.find((side) => side === value);
          if (!mySide) return;
          update.mutate({ mySide });
          setSide(mySide);
        }}
      >
        {LEFT_TO_RIGHT.map((side) => (
          <ToggleGroupItem key={side} value={side} className="flex-none px-3.5 text-[13px]">
            {/* Names can be 20 characters; keep the pill from crowding out its label. */}
            <span className="max-w-24 truncate">{settings[side].name}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </SettingRow>
  );
}

/** One side's rows. The name is edited locally and saved on blur or Enter, if it changed. */
function SideRows({ side, sideSettings }: { side: Side; sideSettings: SideSettings }) {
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
    <div role="group" aria-label={SIDE_TITLE[side]} className="flex flex-col">
      <SettingRow label={`${SIDE_TITLE[side]} name`} labelFor={nameId}>
        <Input
          id={nameId}
          className="w-32.5 rounded-[10px] bg-white/8 px-2.5 text-right text-[15px]"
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
      </SettingRow>
      <SettingSwitch
        label="Away mode"
        hint="Pauses this side, mirrors the other"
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

/**
 * "My side of the bed" in its own card, so it does not read as a switch for which side's settings
 * follow; then each side's own settings.
 */
export function SideSettingsSection({ settings }: { settings: Settings }) {
  return (
    <>
      <SettingsGroup title="Your side">
        <MySide settings={settings} />
      </SettingsGroup>
      <SettingsGroup title="Sides">
        {LEFT_TO_RIGHT.map((side) => (
          <SideRows key={side} side={side} sideSettings={settings[side]} />
        ))}
        <SettingsHint>
          Away mode disables schedules and temperature control for one side. That side will mirror
          any temperature or schedule changes from the active side. If both sides are in away mode,
          no schedules will apply.
        </SettingsHint>
      </SettingsGroup>
    </>
  );
}
