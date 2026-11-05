import { MetricsRangeSchema, SleepWindowUpdateSchema } from '@free-sleep/shared';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import {
  deleteSleepRecord,
  listMovement,
  listSleepRecords,
  listVitals,
  summarizeVitals,
  updateSleepWindow,
} from '../db/repositories/metrics.ts';
import type { ApiDeps } from './deps.ts';
import { protectedProcedure, publicProcedure, router } from './trpc.ts';

export function createMetricsRouter(deps: ApiDeps) {
  return router({
    sleep: router({
      list: publicProcedure
        .input(MetricsRangeSchema)
        .query(({ input }) => listSleepRecords(deps.db, input)),
      updateWindow: protectedProcedure.input(SleepWindowUpdateSchema).mutation(({ input }) => {
        const updated = updateSleepWindow(deps.db, input);
        if (!updated)
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: `No sleep record ${String(input.id)}`,
          });
        return updated;
      }),
      delete: protectedProcedure
        .input(z.strictObject({ id: z.number().int() }))
        .mutation(({ input }) => {
          deleteSleepRecord(deps.db, input.id);
        }),
    }),
    vitals: router({
      list: publicProcedure
        .input(MetricsRangeSchema)
        .query(({ input }) => listVitals(deps.db, input)),
      summary: publicProcedure
        .input(MetricsRangeSchema)
        .query(({ input }) => summarizeVitals(deps.db, input)),
    }),
    movement: router({
      list: publicProcedure
        .input(MetricsRangeSchema)
        .query(({ input }) => listMovement(deps.db, input)),
    }),
    presence: router({
      get: publicProcedure.query(() => deps.presence.get()),
    }),
  });
}
