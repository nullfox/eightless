import { serveStatic } from '@hono/node-server/serve-static';
import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import { Hono } from 'hono';
import type { AppRouter } from '../trpc/appRouter.ts';

/** HTTP surface: tRPC under `/trpc`, the built SPA for everything else. */
export function createHttpApp(deps: { appRouter: AppRouter; publicDir: string }) {
  const app = new Hono();

  app.all('/trpc/*', (context) =>
    fetchRequestHandler({
      endpoint: '/trpc',
      req: context.req.raw,
      router: deps.appRouter,
    }),
  );

  app.use('/*', serveStatic({ root: deps.publicDir }));
  // Client-side routes (/schedules, /settings, ...) all load the SPA shell.
  app.get('/*', serveStatic({ root: deps.publicDir, path: 'index.html' }));

  return app;
}
