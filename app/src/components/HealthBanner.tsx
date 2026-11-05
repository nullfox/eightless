import { useQuery } from '@tanstack/react-query';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { useTRPC } from '@/lib/trpc';

/**
 * Rule 4.4: if the legacy settings import failed, nothing is scheduled; say so on every page
 * with the failing file and field.
 */
export function HealthBanner() {
  const trpc = useTRPC();
  const health = useQuery({ ...trpc.system.health.queryOptions(), refetchInterval: 30_000 });
  const importFailure = health.data?.components.find(
    (entry) => entry.name === 'legacyImport' && entry.status === 'failed',
  );
  if (!importFailure) return null;
  return (
    <Alert variant="destructive" role="alert">
      <AlertTitle>Settings could not be imported</AlertTitle>
      <AlertDescription>
        {importFailure.message} Schedules are not running. Fix the file over SSH and restart the
        service.
      </AlertDescription>
    </Alert>
  );
}
