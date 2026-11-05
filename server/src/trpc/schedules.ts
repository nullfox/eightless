import { DAYS_OF_WEEK, isPowerScheduleDurationValid, SchedulesSchema } from '@free-sleep/shared';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { getFeatureFlags } from '../db/repositories/featureFlags.ts';
import { getSchedules, saveSchedules } from '../db/repositories/schedules.ts';
import { getSettings } from '../db/repositories/settings.ts';
import { planEvents } from '../scheduling/planner.ts';
import type { ApiDeps } from './deps.ts';
import { protectedProcedure, publicProcedure, router } from './trpc.ts';

export function createSchedulesRouter(deps: ApiDeps) {
  return router({
    get: publicProcedure.query(() => getSchedules(deps.db)),

    save: protectedProcedure.input(SchedulesSchema).mutation(({ input }) => {
      // Equal on/off times would power on and off at the same instant.
      for (const side of ['left', 'right'] as const) {
        for (const day of DAYS_OF_WEEK) {
          const { power } = input[side][day];
          if (!isPowerScheduleDurationValid(power.on, power.off)) {
            throw new TRPCError({
              code: 'BAD_REQUEST',
              message: `${side} ${day}: power on and off must differ`,
            });
          }
        }
      }
      saveSchedules(deps.db, input);
      deps.scheduler?.markEdited();
      return input;
    }),

    /** The next planned events (within a week), for the UI. */
    preview: publicProcedure
      .input(z.strictObject({ count: z.number().int().min(1).max(100) }))
      .query(({ input }) => {
        const now = deps.now();
        return planEvents({
          settings: getSettings(deps.db),
          schedules: getSchedules(deps.db),
          biometricsEnabled: getFeatureFlags(deps.db).biometrics,
          from: now,
          to: now + 7 * 86_400,
        }).slice(0, input.count);
      }),
  });
}
