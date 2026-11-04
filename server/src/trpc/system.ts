import type { ServerInfo } from '../system/version.ts';
import { publicProcedure, router } from './trpc.ts';

export function createSystemRouter(deps: { serverInfo: ServerInfo }) {
  return router({
    version: publicProcedure.query(() => deps.serverInfo),
  });
}
