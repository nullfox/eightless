import { and, asc, eq, gte, lte } from 'drizzle-orm';
import type { Db } from '../connection.ts';
import { jobRuns, type JOB_RUN_STATUSES } from '../schema.ts';

export type JobRunStatus = (typeof JOB_RUN_STATUSES)[number];
export type JobRun = typeof jobRuns.$inferSelect;

export function getJobRun(db: Db, jobKey: string, fireAt: number): JobRun | undefined {
  return db
    .select()
    .from(jobRuns)
    .where(and(eq(jobRuns.jobKey, jobKey), eq(jobRuns.fireAt, fireAt)))
    .get();
}

/**
 * Inserts a 'running' row unless one exists for (jobKey, fireAt). Returns false if the event was
 * already claimed, which is how at-most-once events avoid running twice.
 */
export function claimJobRun(
  db: Db,
  run: { jobKey: string; fireAt: number; kind: string; startedAt: number },
): boolean {
  const result = db
    .insert(jobRuns)
    .values({ ...run, status: 'running' })
    .onConflictDoNothing()
    .run();
  return result.changes === 1;
}

/** Writes the outcome of an event, replacing any earlier row for it. */
export function recordJobRun(
  db: Db,
  run: {
    jobKey: string;
    fireAt: number;
    kind: string;
    status: JobRunStatus;
    startedAt: number | null;
    finishedAt: number;
    detail: string | null;
  },
): void {
  db.insert(jobRuns)
    .values(run)
    .onConflictDoUpdate({
      target: [jobRuns.jobKey, jobRuns.fireAt],
      set: {
        status: run.status,
        startedAt: run.startedAt,
        finishedAt: run.finishedAt,
        detail: run.detail,
      },
    })
    .run();
}

export function listJobRuns(db: Db, range: { from: number; to: number }): JobRun[] {
  return db
    .select()
    .from(jobRuns)
    .where(and(gte(jobRuns.fireAt, range.from), lte(jobRuns.fireAt, range.to)))
    .orderBy(asc(jobRuns.fireAt), asc(jobRuns.jobKey))
    .all();
}
