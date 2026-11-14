import {
  DAYS_OF_WEEK,
  isPowerScheduleDurationValid,
  SchedulesSchema,
  SideSchema,
} from '@free-sleep/shared';
import { TRPCError } from '@trpc/server';
import { DateTime } from 'luxon';
import { z } from 'zod';
import { getFeatureFlags } from '../db/repositories/featureFlags.ts';
import { presenceEventsAround } from '../db/repositories/presenceEvents.ts';
import { getSchedules, saveSchedules } from '../db/repositories/schedules.ts';
import { getSettings } from '../db/repositories/settings.ts';
import { buildNightOverlay } from '../scheduling/overlay.ts';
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

    /**
     * Last night and tonight (noon to noon in the Pod's time zone), each with the schedule against
     * who was in bed. Last night uses today's schedule: earlier edits are not kept.
     */
    overlay: publicProcedure.input(z.strictObject({ side: SideSchema })).query(({ input }) => {
      const now = deps.now();
      const settings = getSettings(deps.db);
      const schedules = getSchedules(deps.db);
      const noon = DateTime.fromSeconds(now, { zone: settings.timeZone })
        .startOf('day')
        .set({ hour: 12 })
        .toSeconds();
      return [
        { from: noon - 86_400, to: noon },
        { from: noon, to: noon + 86_400 },
      ].map((window) =>
        buildNightOverlay({
          side: input.side,
          events: planEvents({
            settings,
            schedules,
            biometricsEnabled: false,
            from: window.from,
            to: window.to,
          }).filter((event) => 'side' in event && event.side === input.side),
          presence: presenceEventsAround(deps.db, input.side, window),
          window,
          now,
        }),
      );
    }),
  });
}
