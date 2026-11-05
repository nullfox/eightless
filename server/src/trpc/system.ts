import { ApiTokenUpdateSchema } from '@free-sleep/shared';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { setApiTokenHash } from '../db/repositories/settings.ts';
import { hashToken } from '../http/auth.ts';
import { listLogFiles, readLogTail } from '../system/logs.ts';
import type { ApiDeps } from './deps.ts';
import { protectedProcedure, publicProcedure, router } from './trpc.ts';

const LOG_LIMITS = { maxLines: 1000, maxBytes: 512 * 1024 };

export function createSystemRouter(deps: ApiDeps) {
  return router({
    version: publicProcedure.query(async () => ({
      current: deps.serverInfo,
      update: await deps.checkForUpdate(),
    })),
    health: publicProcedure.query(() => deps.health()),
    logFiles: protectedProcedure.query(() => listLogFiles(deps.logFolders)),
    logs: protectedProcedure
      .input(z.strictObject({ name: z.string().min(1).max(255) }))
      .query(async ({ input }) => {
        const tail = await readLogTail(deps.logFolders, input.name, LOG_LIMITS);
        if (!tail) throw new TRPCError({ code: 'NOT_FOUND', message: `No log file ${input.name}` });
        return tail;
      }),
    reboot: protectedProcedure.mutation(() => deps.commands.reboot()),
    update: protectedProcedure.mutation(() => deps.commands.update()),
    /** null clears the token (writes open to the LAN again). */
    setApiToken: protectedProcedure.input(ApiTokenUpdateSchema).mutation(({ input }) => {
      setApiTokenHash(deps.db, input.token === null ? null : hashToken(input.token));
    }),
  });
}
