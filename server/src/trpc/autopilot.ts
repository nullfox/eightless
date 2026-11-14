import { AutopilotConfigUpdateSchema, SideSchema } from '@free-sleep/shared';
import { DateTime } from 'luxon';
import { z } from 'zod';
import { morningBrief, nightSummary } from '../autopilot/brief.ts';
import { nightEnd, scheduledTargetAt } from '../autopilot/baseline.ts';
import { replayNights } from '../autopilot/backtest.ts';
import { whoControls } from '../autopilot/controller.ts';
import {
  getAutopilotConfig,
  latestDecision,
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

    /** The schedule's value now, who controls the side, and the night's decisions (Control page badge and timeline). */
    tonight: publicProcedure.input(SideInput).query(({ input }) => {
      const now = deps.now();
      const config = getAutopilotConfig(deps.db, input.side);
      return {
        now,
        config,
        controller: whoControls({
          config,
          latest: latestDecision(deps.db, input.side, now - 16 * 3600),
          isOn: deps.monitor.latest()?.[input.side].isOn,
          awayMode: getSettings(deps.db)[input.side].awayMode,
          now,
        }),
        baselineF: scheduledTargetAt(context(), input.side, now) ?? null,
        decisions: listDecisions(deps.db, input.side, { from: now - 16 * 3600, to: now }),
      };
    }),

    /**
     * What this side's current settings would have done on each of the last few nights (noon to
     * noon), from the stored presence and heart rate. Uses today's schedule for every night.
     */
    backtest: publicProcedure
      .input(z.strictObject({ side: SideSchema, nights: z.number().int().min(1).max(5) }))
      .query(({ input }) => {
        const config = getAutopilotConfig(deps.db, input.side);
        const today = DateTime.fromSeconds(deps.now(), { zone: getSettings(deps.db).timeZone });
        return replayNights(deps.db, {
          side: input.side,
          from: today.minus({ days: input.nights }).toISODate() ?? '',
          to: today.minus({ days: 1 }).toISODate() ?? '',
          profile: config.profile,
          maxDeltaF: config.maxDeltaF,
          rules: config.rules,
        });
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
