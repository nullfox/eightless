import type { AppRouter } from '@free-sleep/server/trpc';
import { createTRPCClient, httpBatchLink } from '@trpc/client';
import { createTRPCContext } from '@trpc/tanstack-react-query';

export const { TRPCProvider, useTRPC } = createTRPCContext<AppRouter>();

type BatchLinkOptions = Parameters<typeof httpBatchLink<AppRouter>>[0];

/** `fetch` is injectable so component tests can answer without a server. */
export function createTrpcClient(options: BatchLinkOptions) {
  return createTRPCClient<AppRouter>({ links: [httpBatchLink(options)] });
}
