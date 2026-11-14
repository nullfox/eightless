import { ApiTokenUpdateSchema, SampleRangeSchema } from '@free-sleep/shared';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { setApiTokenHash } from '../db/repositories/settings.ts';
import { currentBootSamples, systemSamplesBetween } from '../db/repositories/systemSamples.ts';
import { hashToken } from '../http/auth.ts';
import { loadHealthHistory } from '../system/healthHistory.ts';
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
    /** Each component's last 24 hours and the incidents in them. */
    healthHistory: publicProcedure.query(() => loadHealthHistory(deps.db, deps.now())),
    /** The first and latest sample since the Pod last booted; null before the first sample. */
    currentBoot: publicProcedure.query(() => currentBootSamples(deps.db) ?? null),
    samples: protectedProcedure
      .input(SampleRangeSchema)
      .query(({ input }) => systemSamplesBetween(deps.db, input)),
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
