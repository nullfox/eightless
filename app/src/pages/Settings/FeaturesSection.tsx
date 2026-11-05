import type { ServiceStatus } from '@free-sleep/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useTRPC } from '@/lib/trpc';
import { SettingSwitch, SettingsGroup } from './SettingsLayout.tsx';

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

  if (!services.data) {
    return (
      <SettingsGroup title="Features">
        <Skeleton className="my-4 h-40" />
      </SettingsGroup>
    );
  }
  const { biometrics, sentryLogging } = services.data;
  const installation = biometrics.jobs.installation;
  const busy = update.isPending || install.isPending;

  return (
    <SettingsGroup title="Features">
      <SettingSwitch
        label="Biometrics"
        hint="Heart rate, HRV and breathing"
        checked={biometrics.enabled}
        disabled={busy || installation.status !== 'healthy'}
        onCheckedChange={(enabled) => {
          update.mutate({ biometrics: { enabled } });
        }}
      />
      {installation.status !== 'healthy' && (
        <div className="flex flex-col gap-2 py-3.5 text-sm">
          <p>
            Installation: <span className="font-medium">{INSTALL_STATUS[installation.status]}</span>
          </p>
          <p className="text-muted-foreground text-xs">
            Install biometrics first; once the installation succeeds you can turn this on and off.
          </p>
          {installation.message && (
            <p className="text-destructive break-words whitespace-pre-wrap">
              {installation.message}
            </p>
          )}
          <Button
            variant="secondary"
            className="w-full text-sm"
            disabled={busy || installing(installation.status)}
            onClick={() => {
              install.mutate();
            }}
          >
            Install biometrics
          </Button>
          <p className="text-muted-foreground text-xs">
            If the installation does not finish, run this on the Pod over SSH:
          </p>
          <code className="block rounded-[10px] bg-black/20 p-3 text-xs break-all">
            sh /home/dac/free-sleep/scripts/enable_biometrics.sh
          </code>
        </div>
      )}
      <SettingSwitch
        label="Sentry error reporting"
        hint="Send anonymous error reports to the maintainers"
        checked={sentryLogging.enabled}
        disabled={busy}
        onCheckedChange={(enabled) => {
          update.mutate({ sentryLogging: { enabled } });
        }}
      />
    </SettingsGroup>
  );
}
