import { getConnInfo } from '@hono/node-server/conninfo';
import { serveStatic } from '@hono/node-server/serve-static';
import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import type { Context } from 'hono';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { getApiTokenHash } from '../db/repositories/settings.ts';
import type { AppRouter } from '../trpc/appRouter.ts';
import type { ApiDeps } from '../trpc/deps.ts';
import { isAuthorized } from './auth.ts';
import { createInternalRest } from './internalRest.ts';

const remoteFromSocket = (context: Context) => getConnInfo(context).remote.address;

/** tRPC under /trpc, Internal REST v1 under /api, the built SPA for everything else. */
export function createHttpApp(options: {
  appRouter: AppRouter;
  deps: ApiDeps;
  publicDir: string;
  /** Extra origin allowed cross-origin (env ALLOWED_ORIGIN); same origin needs nothing. */
  allowedOrigin: string | undefined;
  /** Tests pass a fixed address; the server reads the socket. */
  remoteAddress?: (context: Context) => string | undefined;
}) {
  const remoteAddress = options.remoteAddress ?? remoteFromSocket;
  const app = new Hono();

  if (options.allowedOrigin !== undefined) app.use('*', cors({ origin: options.allowedOrigin }));

  app.all('/trpc/*', (context) =>
    fetchRequestHandler({
      endpoint: '/trpc',
      req: context.req.raw,
      router: options.appRouter,
      createContext: () => ({
        authorized: isAuthorized({
          tokenHash: getApiTokenHash(options.deps.db),
          authorization: context.req.header('authorization'),
          remoteAddress: remoteAddress(context),
        }),
      }),
      onError: ({ error, path }) => {
        if (error.code === 'INTERNAL_SERVER_ERROR')
          console.error(`tRPC ${path ?? '?'} failed:`, error.cause ?? error);
      },
    }),
  );

  app.route('/api', createInternalRest(options.deps, remoteAddress));

  app.use('/*', serveStatic({ root: options.publicDir }));
  // Client-side routes (/schedules, /settings, ...) all load the SPA shell.
  app.get('/*', serveStatic({ root: options.publicDir, path: 'index.html' }));

  // Internal REST errors: logged here, never a stack in the response.
  app.onError((error, context) => {
    console.error(`${context.req.method} ${context.req.path} failed:`, error);
    return context.json({ error: { message: error.message } }, 500);
  });

  return app;
}
