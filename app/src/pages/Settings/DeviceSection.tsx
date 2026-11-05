import type { Settings } from '@free-sleep/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { CheckCircle2, Wifi, WifiHigh, WifiLow } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useTRPC } from '@/lib/trpc';
import { SettingSwitch, SettingsSection } from './SettingsLayout.tsx';
import { UpdateDialog } from './UpdateDialog.tsx';
import { useUpdateSettings } from './useSettings.ts';

/** The driver reports this when it cannot tell the model. */
const UNKNOWN_MODEL = 'Version not found';

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="flex flex-wrap justify-end gap-1.5">{children}</span>
    </div>
  );
}

/** Thresholds as the old WiFi chip: under 40 % weak, under 70 % fair. */
function WifiStrength({ percent }: { percent: number }) {
  if (percent === 0) return null;
  const { label, Icon } =
    percent < 40
      ? { label: 'Weak', Icon: WifiLow }
      : percent < 70
        ? { label: 'Fair', Icon: WifiHigh }
        : { label: 'Good', Icon: Wifi };
  return (
    <InfoRow label="Wi-Fi strength">
      <Badge variant={percent < 40 ? 'destructive' : 'secondary'} className="h-6 px-2.5">
        <Icon aria-hidden />
        {label}, {percent}%
      </Badge>
    </InfoRow>
  );
}

function VersionStatus() {
  const trpc = useTRPC();
  const version = useQuery(trpc.system.version.queryOptions());
  if (!version.data) return null;
  const { current, update } = version.data;

  // Over JSON the failed check arrives as { reason } (its `latest: undefined` is dropped).
  if ('reason' in update) {
    return (
      <p className="text-muted-foreground text-sm">Could not check for updates: {update.reason}</p>
    );
  }
  if (update.updateAvailable !== true) {
    return (
      <p className="flex items-center gap-2 text-sm">
        <CheckCircle2 aria-hidden className="size-4" />
        Up to date
      </p>
    );
  }
  return (
    <Alert>
      <AlertTitle>Free Sleep update available</AlertTitle>
      <AlertDescription className="flex flex-col gap-2">
        <span>Latest version: {update.latest.version}</span>
        <span>Current version: {current.version}</span>
        <UpdateDialog current={current.version} latest={update.latest.version} />
      </AlertDescription>
    </Alert>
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
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="outline" className="min-h-11 w-full" disabled={reboot.isPending}>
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
  );
}

export function DeviceSection({ settings }: { settings: Settings }) {
  const trpc = useTRPC();
  const status = useQuery(trpc.device.status.queryOptions());
  const update = useUpdateSettings();
  const device = status.data;

  return (
    <SettingsSection title="Device">
      {device && (
        <div className="flex flex-col gap-3">
          <InfoRow label="Device">
            {device.coverVersion !== UNKNOWN_MODEL && (
              <Badge variant="secondary">{device.coverVersion} cover</Badge>
            )}
            {device.hubVersion !== UNKNOWN_MODEL && (
              <Badge variant="secondary">{device.hubVersion} hub</Badge>
            )}
          </InfoRow>
          <InfoRow label="Free Sleep build">
            <Badge variant="secondary">v{device.freeSleep.version}</Badge>
            <Badge variant="secondary">{device.freeSleep.branch}</Badge>
          </InfoRow>
          <WifiStrength percent={device.wifiStrength} />
        </div>
      )}
      <VersionStatus />
      <RebootButton />
      <SettingSwitch
        label="Reboot once a day"
        checked={settings.rebootDaily}
        disabled={update.isPending}
        onCheckedChange={(rebootDaily) => {
          update.mutate({ rebootDaily });
        }}
      >
        Automatically reboot the Pod once a day to keep it running smoothly. The reboot is scheduled
        1 hour before the daily prime time.
      </SettingSwitch>
    </SettingsSection>
  );
}
