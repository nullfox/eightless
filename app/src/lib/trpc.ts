import type { AppRouter } from '@free-sleep/server/trpc';
import { createTRPCClient, httpBatchLink, httpSubscriptionLink, splitLink } from '@trpc/client';
import { createTRPCContext } from '@trpc/tanstack-react-query';
import { readApiToken } from './apiToken.ts';

export const { TRPCProvider, useTRPC, useTRPCClient } = createTRPCContext<AppRouter>();

type BatchLinkOptions = Parameters<typeof httpBatchLink<AppRouter>>[0];

const authorization = () => {
  const token = readApiToken();
  return token === undefined ? {} : { authorization: `Bearer ${token}` };
};

/** Queries and mutations batch over HTTP; subscriptions (device.onStatus) use SSE. */
export function createTrpcClient(options: { url: string; fetch?: BatchLinkOptions['fetch'] }) {
  return createTRPCClient<AppRouter>({
    links: [
      splitLink({
        condition: (operation) => operation.type === 'subscription',
        true: httpSubscriptionLink({ url: options.url }),
        false: httpBatchLink({
          url: options.url,
          headers: authorization,
          ...(options.fetch ? { fetch: options.fetch } : {}),
        }),
      }),
    ],
  });
}
