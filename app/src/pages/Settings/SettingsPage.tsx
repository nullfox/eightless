import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { AutopilotSettings } from '@/components/autopilot/AutopilotSettings';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { ApiTokenSection } from './ApiTokenSection.tsx';
import { DeviceSection } from './DeviceSection.tsx';
import { DeviceSettingsSection } from './DeviceSettingsSection.tsx';
import { FeaturesSection } from './FeaturesSection.tsx';
import { LicenseDialog } from './LicenseDialog.tsx';
import { PrimingSection } from './PrimingSection.tsx';
import { SideSettingsSection } from './SideSettingsSection.tsx';
import { useSettings } from './useSettings.ts';

/** New installs start in UTC; schedules run in the Pod's zone, so ask the owner to pick theirs. */
const DEFAULT_TIME_ZONE = 'UTC';

export function SettingsPage() {
  const settings = useSettings();

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Settings</h1>
      {settings.isPending && <Skeleton className="h-64" />}
      {settings.isError && (
        <Alert variant="destructive">
          <AlertTitle>Settings could not be loaded</AlertTitle>
          <AlertDescription>{settings.error.message}</AlertDescription>
        </Alert>
      )}
      {settings.data && (
        <>
          {settings.data.timeZone === DEFAULT_TIME_ZONE && (
            <Alert>
              <AlertTitle>Check the Pod&apos;s time zone</AlertTitle>
              <AlertDescription>
                The Pod is set to UTC. Schedules, priming and reboots run at the Pod&apos;s local
                time, so choose your time zone below unless you really live in UTC.
              </AlertDescription>
            </Alert>
          )}
          <ErrorBoundary label="Device settings">
            <DeviceSettingsSection settings={settings.data} />
          </ErrorBoundary>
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
            <AutopilotSettings />
          </ErrorBoundary>
          <ErrorBoundary label="API token">
            <ApiTokenSection />
          </ErrorBoundary>
          <ErrorBoundary label="Device info">
            <DeviceSection settings={settings.data} />
          </ErrorBoundary>
        </>
      )}
      <LicenseDialog />
    </div>
  );
}
