import { AutopilotConfigUpdateSchema, SideSchema } from '@free-sleep/shared';
import { z } from 'zod';
import { morningBrief, nightSummary } from '../autopilot/brief.ts';
import { nightEnd, scheduledTargetAt } from '../autopilot/baseline.ts';
import {
  getAutopilotConfig,
  listDecisions,
  saveAutopilotConfig,
} from '../db/repositories/autopilot.ts';
import { getSchedules } from '../db/repositories/schedules.ts';
import { getSettings } from '../db/repositories/settings.ts';
import type { ApiDeps } from './deps.ts';
import { protectedProcedure, publicProcedure, router } from './trpc.ts';

const SideInput = z.strictObject({ side: SideSchema });

export function createAutopilotRouter(deps: ApiDeps) {
  const context = () => ({ settings: getSettings(deps.db), schedules: getSchedules(deps.db) });

  return router({
    getConfig: publicProcedure.query(() => ({
      left: getAutopilotConfig(deps.db, 'left'),
      right: getAutopilotConfig(deps.db, 'right'),
    })),

    setConfig: protectedProcedure.input(AutopilotConfigUpdateSchema).mutation(({ input }) => {
      saveAutopilotConfig(deps.db, input.side, input.config);
      return getAutopilotConfig(deps.db, input.side);
    }),

    /** One tap: no Autopilot changes until this side's night ends (alarm or power-off), else 12 h. */
    pauseTonight: protectedProcedure.input(SideInput).mutation(({ input }) => {
      const now = deps.now();
      const until = nightEnd(context(), input.side, now).plannedWake ?? now + 12 * 3600;
      saveAutopilotConfig(deps.db, input.side, {
        ...getAutopilotConfig(deps.db, input.side),
        pausedUntil: until,
      });
      return getAutopilotConfig(deps.db, input.side);
    }),

    resume: protectedProcedure.input(SideInput).mutation(({ input }) => {
      saveAutopilotConfig(deps.db, input.side, {
        ...getAutopilotConfig(deps.db, input.side),
        pausedUntil: 0,
      });
      return getAutopilotConfig(deps.db, input.side);
    }),

    /** The schedule's value now, and the night's decisions so far (the Control page badge and timeline). */
    tonight: publicProcedure.input(SideInput).query(({ input }) => {
      const now = deps.now();
      return {
        now,
        config: getAutopilotConfig(deps.db, input.side),
        baselineF: scheduledTargetAt(context(), input.side, now) ?? null,
        decisions: listDecisions(deps.db, input.side, { from: now - 16 * 3600, to: now }),
      };
    }),

    decisions: publicProcedure
      .input(z.strictObject({ side: SideSchema, from: z.number().int(), to: z.number().int() }))
      .query(({ input }) => listDecisions(deps.db, input.side, input)),

    nightSummary: publicProcedure
      .input(SideInput)
      .query(({ input }) =>
        nightSummary({ db: deps.db, now: deps.now(), context: context() }, input.side),
      ),

    morningBrief: publicProcedure.input(SideInput).query(({ input }) => {
      const summary = nightSummary(
        { db: deps.db, now: deps.now(), context: context() },
        input.side,
      );
      const { timeZone, temperatureFormat } = getSettings(deps.db);
      return {
        now: deps.now(),
        summary,
        lines: morningBrief(summary, { timeZone, temperatureFormat }),
      };
    }),
  });
}
