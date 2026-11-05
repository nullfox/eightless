// Renders a component with a fake tRPC server: `responses` maps a procedure path
// (e.g. 'settings.get') to the data it returns, or to a function of the input. Mutations are
// recorded in `calls`. Unknown paths fail the request, so a test notices a missing fake.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { TRPCProvider, createTrpcClient } from '@/lib/trpc';

export type FakeResponses = Record<string, unknown>;
export type ApiCall = { path: string; input: unknown };

type Responder = (input: unknown) => unknown;
const isResponder = (value: unknown): value is Responder => typeof value === 'function';
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** tRPC batches send inputs as { "0": ..., "1": ... } in the body (mutations) or query string. */
function parseInputs(url: URL, body: string | undefined, count: number): unknown[] {
  const raw = body ?? url.searchParams.get('input');
  if (raw === null) return Array.from({ length: count }, () => undefined);
  const parsed: unknown = JSON.parse(raw);
  return Array.from({ length: count }, (_, index) =>
    isRecord(parsed) ? parsed[String(index)] : undefined,
  );
}

export function renderWithApi(
  ui: ReactNode,
  options: { responses: FakeResponses; route?: string },
) {
  const calls: ApiCall[] = [];
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const trpcClient = createTrpcClient({
    url: 'http://pod.test/trpc',
    fetch: async (input, init) => {
      const url = new URL(
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      );
      const paths = decodeURIComponent(url.pathname.replace('/trpc/', '')).split(',');
      const body = typeof init?.body === 'string' ? init.body : undefined;
      const inputs = parseInputs(url, body, paths.length);
      const results = paths.map((path, index) => {
        calls.push({ path, input: inputs[index] });
        if (!(path in options.responses)) {
          return {
            error: {
              message: `No fake for ${path}`,
              code: -32004,
              data: { code: 'NOT_FOUND', httpStatus: 404, path },
            },
          };
        }
        const response = options.responses[path];
        return { result: { data: isResponder(response) ? response(inputs[index]) : response } };
      });
      return Promise.resolve(Response.json(results));
    },
  });
  // A data router like the app's, so hooks such as useBlocker work in tests.
  const router = createMemoryRouter([{ path: '*', element: ui }], {
    initialEntries: [options.route ?? '/'],
  });
  const rendered = render(
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        <RouterProvider router={router} />
      </TRPCProvider>
    </QueryClientProvider>,
  );
  return { ...rendered, calls, queryClient, router };
}
