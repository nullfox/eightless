// Records every Python job run in service_health (analyzeSleepLeft, calibrateRight, ...), the
// names the old servicesDB.json used, so the status page and GET /api/services show them.
import type { Side } from '@free-sleep/shared';
import type { Db } from '../db/connection.ts';
import { setServiceHealth } from '../db/repositories/serviceHealth.ts';
import type { PythonJobs, PythonOutcome } from './pythonJobs.ts';

const capitalize = (side: Side) => (side === 'left' ? 'Left' : 'Right');

export function withHealthReporting(
  jobs: PythonJobs,
  deps: { db: Db; now: () => number },
): PythonJobs {
  const report = async (
    name: string,
    run: () => Promise<PythonOutcome>,
  ): Promise<PythonOutcome> => {
    setServiceHealth(deps.db, { name, status: 'started', message: '', updatedAt: deps.now() });
    try {
      const outcome = await run();
      const status = outcome.kind === 'succeeded' ? 'healthy' : 'not_started';
      const message = outcome.kind === 'succeeded' ? '' : outcome.reason;
      setServiceHealth(deps.db, { name, status, message, updatedAt: deps.now() });
      return outcome;
    } catch (error) {
      setServiceHealth(deps.db, {
        name,
        status: 'failed',
        message: error instanceof Error ? error.message : String(error),
        updatedAt: deps.now(),
      });
      throw error;
    }
  };
  return {
    analyzeSleep: (side, start, end) =>
      report(`analyzeSleep${capitalize(side)}`, () => jobs.analyzeSleep(side, start, end)),
    calibrate: (side, start, end) =>
      report(`calibrate${capitalize(side)}`, () => jobs.calibrate(side, start, end)),
  };
}
