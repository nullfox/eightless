import { AutopilotSettings } from '@/components/autopilot/AutopilotSettings';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { LogoMark } from '@/components/Logo';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiTokenSection } from './ApiTokenSection.tsx';
import { DeviceSection } from './DeviceSection.tsx';
import { FeaturesSection } from './FeaturesSection.tsx';
import { LicenseDialog } from './LicenseDialog.tsx';
import { PrimingSection } from './PrimingSection.tsx';
import { SettingsGroup } from './SettingsLayout.tsx';
import { SideSettingsSection } from './SideSettingsSection.tsx';
import { useSettings } from './useSettings.ts';

/** New installs start in UTC; schedules run in the Pod's zone, so ask the owner to pick theirs. */
const DEFAULT_TIME_ZONE = 'UTC';

/** One column on phones; from 900 px, sides/priming/features left and the device right. */
export function SettingsPage() {
  const settings = useSettings();

  return (
    <div className="flex flex-col gap-4.5">
      <h1 className="text-[30px] font-semibold tracking-[-0.03em]">Settings</h1>
      {settings.isPending && <Skeleton className="h-64 rounded-[22px]" />}
      {settings.isError && (
        <Alert variant="destructive">
          <AlertTitle>Settings could not be loaded</AlertTitle>
          <AlertDescription>{settings.error.message}</AlertDescription>
        </Alert>
      )}
      {settings.data?.timeZone === DEFAULT_TIME_ZONE && (
        <Alert>
          <AlertTitle>Check the Pod&apos;s time zone</AlertTitle>
          <AlertDescription>
            The Pod is set to UTC. Schedules, priming and reboots run at the Pod&apos;s local time,
            so choose your time zone under Device unless you really live in UTC.
          </AlertDescription>
        </Alert>
      )}
      <div className="grid items-start gap-4.5 min-[900px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        {settings.data && (
          <div className="flex min-w-0 flex-col gap-4.5">
            <ErrorBoundary label="Side settings">
              <SideSettingsSection settings={settings.data} />
            </ErrorBoundary>
            <ErrorBoundary label="Priming settings">
              <PrimingSection settings={settings.data} />
            </ErrorBoundary>
            <ErrorBoundary label="Features">
              <FeaturesSection />
            </ErrorBoundary>
            <ErrorBoundary label="Autopilot">
              <SettingsGroup title="Autopilot">
                <AutopilotSettings />
              </SettingsGroup>
            </ErrorBoundary>
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-4.5">
          {settings.data && (
            <>
              <ErrorBoundary label="Device">
                <DeviceSection settings={settings.data} />
              </ErrorBoundary>
              <ErrorBoundary label="API token">
                <ApiTokenSection />
              </ErrorBoundary>
            </>
          )}
          <SettingsGroup title="About">
            <LicenseDialog />
          </SettingsGroup>
          <footer className="flex flex-col items-center gap-2 pt-3 pb-1">
            <LogoMark className="h-7 w-5.5" />
            <p className="text-muted-foreground text-[13px]">eightless · free and open source</p>
          </footer>
        </div>
      </div>
    </div>
  );
}
