import type { ServiceStatus } from '@free-sleep/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useTRPC } from '@/lib/trpc';
import { SettingSwitch, SettingsSection } from './SettingsLayout.tsx';

const INSTALL_STATUS: Record<ServiceStatus, string> = {
  not_started: 'Not installed',
  started: 'Installing…',
  restarting: 'Restarting',
  retrying: 'Retrying',
  failed: 'Installation failed',
  healthy: 'Installed',
};

const installing = (status: ServiceStatus | undefined) => status === 'started';

export function FeaturesSection() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const services = useQuery({
    ...trpc.services.get.queryOptions(),
    // Follow an installation while it runs; the script reports its own progress.
    refetchInterval: (query) =>
      installing(query.state.data?.biometrics.jobs.installation.status) ? 5_000 : false,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: trpc.services.get.queryKey() });
  const onError = (error: { message: string }) => {
    toast.error(`Not saved: ${error.message}`);
  };
  const update = useMutation(trpc.services.update.mutationOptions({ onError, onSettled: refresh }));
  const install = useMutation(
    trpc.services.enableBiometrics.mutationOptions({ onError, onSettled: refresh }),
  );

  if (!services.data) return <Skeleton className="h-48" />;
  const { biometrics, sentryLogging } = services.data;
  const installation = biometrics.jobs.installation;
  const busy = update.isPending || install.isPending;

  return (
    <SettingsSection title="Features">
      <SettingSwitch
        label="Biometrics"
        checked={biometrics.enabled}
        disabled={busy || installation.status !== 'healthy'}
        onCheckedChange={(enabled) => {
          update.mutate({ biometrics: { enabled } });
        }}
      >
        Calculate biometrics for the Pod. Install biometrics first; once the installation succeeds
        you can turn this on and off.
      </SettingSwitch>
      <div className="flex flex-col gap-2 text-sm">
        <p>
          Installation: <span className="font-medium">{INSTALL_STATUS[installation.status]}</span>
        </p>
        {installation.message && (
          <p className="text-destructive break-words whitespace-pre-wrap">{installation.message}</p>
        )}
        {installation.status !== 'healthy' && (
          <Button
            variant="outline"
            className="min-h-11 w-full"
            disabled={busy || installing(installation.status)}
            onClick={() => {
              install.mutate();
            }}
          >
            Install biometrics
          </Button>
        )}
        <p className="text-muted-foreground">
          If the installation does not finish, run this on the Pod over SSH:
        </p>
        <code className="block rounded-lg border p-3 text-xs break-all">
          sh /home/dac/free-sleep/scripts/enable_biometrics.sh
        </code>
      </div>
      <div className="border-t pt-4">
        <SettingSwitch
          label="Sentry error reporting"
          checked={sentryLogging.enabled}
          disabled={busy}
          onCheckedChange={(enabled) => {
            update.mutate({ sentryLogging: { enabled } });
          }}
        >
          Help improve stability by sending anonymous error reports to the maintainers.
        </SettingSwitch>
      </div>
    </SettingsSection>
  );
}
