import type { ServerInfo } from '../system/version.ts';
import { createSystemRouter } from './system.ts';
import { router } from './trpc.ts';

export function createAppRouter(deps: { serverInfo: ServerInfo }) {
  return router({
    system: createSystemRouter(deps),
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;
