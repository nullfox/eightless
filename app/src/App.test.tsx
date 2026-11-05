import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { App } from './App.tsx';
import { TRPCProvider, createTrpcClient } from './lib/trpc.ts';

function renderWithServer(respond: () => Response) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const trpcClient = createTrpcClient({
    url: 'http://pod.test/trpc',
    fetch: () => Promise.resolve(respond()),
  });
  render(
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        <App />
      </TRPCProvider>
    </QueryClientProvider>,
  );
}

test('shows the server version', async () => {
  renderWithServer(() =>
    Response.json([
      {
        result: {
          data: { current: { version: '3.0.3', branch: 'main' }, update: { reason: 'offline' } },
        },
      },
    ]),
  );
  expect(await screen.findByText('Server 3.0.3 (main)')).toBeDefined();
});

test('says so when the Pod cannot be reached', async () => {
  renderWithServer(() => new Response('bad gateway', { status: 502 }));
  expect(await screen.findByRole('alert')).toBeDefined();
});
