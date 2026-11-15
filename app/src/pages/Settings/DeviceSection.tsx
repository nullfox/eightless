import type { Settings } from '@free-sleep/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { RotateCcw, Wifi, WifiHigh, WifiLow } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { LedBrightnessRow, TemperatureUnitRow, TimeZoneRow } from './DeviceSettingRows.tsx';
import { LinkRow, SettingRow, SettingSwitch, SettingsGroup } from './SettingsLayout.tsx';
import { UpdateDialog } from './UpdateDialog.tsx';
import { useUpdateSettings } from './useSettings.ts';
import { useDeviceStatusOptions } from '@/lib/deviceStatus';

/** The driver reports this when it cannot tell the model. */
const UNKNOWN_MODEL = 'Version not found';

/** Thresholds as the old WiFi chip: under 40 % weak, under 70 % fair. Hidden at 0 (unknown). */
function WifiRow({ percent }: { percent: number }) {
  if (percent === 0) return null;
  const { label, Icon } =
    percent < 40
      ? { label: 'Weak', Icon: WifiLow }
      : percent < 70
        ? { label: 'Fair', Icon: WifiHigh }
        : { label: 'Good', Icon: Wifi };
  return (
    <SettingRow label="Wi-Fi">
      <span
        className={cn(
          'flex items-center gap-1.5 text-[15px] tabular-nums',
          percent < 40 ? 'text-destructive' : 'text-white/70',
        )}
      >
        <Icon aria-hidden className="size-4.5" />
        {label}, {percent}%
      </span>
    </SettingRow>
  );
}

/** The cover and hub models, when the driver knows them. */
function HardwareRow({ cover, hub }: { cover: string; hub: string }) {
  const parts = [
    cover === UNKNOWN_MODEL ? undefined : `${cover} cover`,
    hub === UNKNOWN_MODEL ? undefined : `${hub} hub`,
  ].filter((part) => part !== undefined);
  if (parts.length === 0) return null;
  return (
    <SettingRow label="Device">
      <span className="text-right text-[15px] text-white/70">{parts.join(' · ')}</span>
    </SettingRow>
  );
}

/** The running build, whether an update is out, and the update flow when one is. */
function SoftwareRow({ build }: { build: { version: string; branch: string } | undefined }) {
  const trpc = useTRPC();
  const version = useQuery(trpc.system.version.queryOptions());
  const update = version.data?.update;
  const available = update !== undefined && 'updateAvailable' in update && update.updateAvailable;

  return (
    <SettingRow
      label="eightless"
      hint={
        <span className="flex flex-col">
          {build && (
            <span className="tabular-nums">
              v{build.version} · {build.branch}
            </span>
          )}
          {/* Over JSON the failed check arrives as { reason } (its `latest: undefined` is dropped). */}
          {update !== undefined &&
            ('reason' in update ? (
              <span>Could not check for updates: {update.reason}</span>
            ) : available ? (
              <span className="text-[#9cc2ff]">Latest version: {update.latest.version}</span>
            ) : (
              <span>Up to date</span>
            ))}
        </span>
      }
    >
      {version.data && update !== undefined && !('reason' in update) && available && (
        <UpdateDialog current={version.data.current.version} latest={update.latest.version} />
      )}
    </SettingRow>
  );
}

/** Green when every health component is ok, blue otherwise; always with words as well. */
function SystemStatusRow() {
  const trpc = useTRPC();
  const health = useQuery(trpc.system.health.queryOptions());
  const components = health.data?.components ?? [];
  const okCount = components.filter((component) => component.status === 'ok').length;
  const allOk = health.data?.status === 'ok';
  return (
    <LinkRow to="/settings/status" label="System status">
      {health.data && (
        <span className="flex items-center gap-1.5 text-sm text-white/70">
          <span
            aria-hidden
            data-slot="status-dot"
            // The design's blue for anything short of healthy.
            className={cn('size-1.75 rounded-full', allOk ? 'bg-success' : 'bg-[#a9c9ff]')}
          />
          {allOk ? 'All healthy' : `${String(okCount)} of ${String(components.length)} healthy`}
        </span>
      )}
    </LinkRow>
  );
}

function RebootButton() {
  const trpc = useTRPC();
  const reboot = useMutation(
    trpc.system.reboot.mutationOptions({
      onSuccess: () => {
        toast.success('The Pod is rebooting');
      },
      onError: (error) => {
        toast.error(`Reboot did not start: ${error.message}`);
      },
    }),
  );
  return (
    <div className="py-3">
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button
            variant="secondary"
            className="min-h-11.5 w-full text-sm"
            disabled={reboot.isPending}
          >
            <RotateCcw aria-hidden />
            Reboot Pod now
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reboot the Pod now?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11"
              onClick={() => {
                reboot.mutate();
              }}
            >
              Reboot
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function DeviceSection({ settings }: { settings: Settings }) {
  const status = useQuery(useDeviceStatusOptions());
  const update = useUpdateSettings();
  const device = status.data;

  return (
    <SettingsGroup title="Device">
      <TemperatureUnitRow settings={settings} />
      <TimeZoneRow settings={settings} />
      <LedBrightnessRow />
      <SettingSwitch
        label="Reboot once a day"
        hint="Automatically reboot the Pod once a day to keep it running smoothly. The reboot is scheduled 1 hour before the daily prime time."
        checked={settings.rebootDaily}
        disabled={update.isPending}
        onCheckedChange={(rebootDaily) => {
          update.mutate({ rebootDaily });
        }}
      />
      <SettingSwitch
        label="Hold sensor calibration"
        hint="Stop the daily recalibration of the bed sensors and keep the current one. Clear the bed, leave it clear for two hours, run the calibration jobs from System status, then turn this on."
        checked={settings.holdCapBaseline}
        disabled={update.isPending}
        onCheckedChange={(holdCapBaseline) => {
          update.mutate({ holdCapBaseline });
        }}
      />
      {device && <WifiRow percent={device.wifiStrength} />}
      {device && <HardwareRow cover={device.coverVersion} hub={device.hubVersion} />}
      <SoftwareRow build={device?.freeSleep} />
      <SystemStatusRow />
      <LinkRow to="/settings/logs" label="Logs" />
      <RebootButton />
    </SettingsGroup>
  );
}
