import { useQuery } from '@tanstack/react-query';
import { useTRPC } from './lib/trpc.ts';

export function App() {
  const trpc = useTRPC();
  const version = useQuery(trpc.system.version.queryOptions());

  return (
    <main>
      <h1>eightless</h1>
      {version.status === 'pending' && <p>Connecting to the Pod…</p>}
      {version.status === 'error' && (
        <p role="alert">Cannot reach the Pod: {version.error.message}</p>
      )}
      {version.status === 'success' && (
        <p>
          Server {version.data.current.version} ({version.data.current.branch})
        </p>
      )}
    </main>
  );
}
