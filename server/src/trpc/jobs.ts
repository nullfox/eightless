import { JobRequestSchema } from '@free-sleep/shared';
import type { ApiDeps } from './deps.ts';
import { protectedProcedure, router } from './trpc.ts';

const HOUR = 3600;

export function createJobsRouter(deps: ApiDeps) {
  return router({
    /**
     * Starts a Python job and returns at once; progress and the result are in service_health.
     * Windows as the old /api/jobs: analysis 12 h back to 1 h ahead, calibration 2 h back to 1 h ahead.
     */
    run: protectedProcedure.input(JobRequestSchema).mutation(({ input }) => {
      const now = deps.now();
      const at = (seconds: number) => new Date(seconds * 1000);
      const job =
        input.job === 'analyzeSleep'
          ? deps.python.analyzeSleep(input.side, at(now - 12 * HOUR), at(now + HOUR))
          : deps.python.calibrate(input.side, at(now - 2 * HOUR), at(now + HOUR));
      // The failure is already recorded in service_health by the health-reporting wrapper.
      job.catch(() => undefined);
      return { started: true };
    }),
  });
}
