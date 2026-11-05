import { describe, expect, test } from 'vitest';
import {
  claimJobRun,
  getJobRun,
  listJobRuns,
  recordJobRun,
} from '../../src/db/repositories/jobRuns.ts';
import { openTestDatabase } from '../support/database.ts';

const run = {
  jobKey: 'prime:both:2026-11-02T14:20',
  fireAt: 1762122000,
  kind: 'prime',
  startedAt: 1762122005,
};

describe('job_runs ledger', () => {
  test('claiming the same event twice reports "already ran" the second time', () => {
    const { db } = openTestDatabase();
    expect(claimJobRun(db, run)).toBe(true);
    expect(claimJobRun(db, run)).toBe(false);
    expect(getJobRun(db, run.jobKey, run.fireAt)?.status).toBe('running');
  });

  test('the same key at a different time is a different event', () => {
    const { db } = openTestDatabase();
    expect(claimJobRun(db, run)).toBe(true);
    expect(claimJobRun(db, { ...run, fireAt: run.fireAt + 86_400 })).toBe(true);
  });

  test('recording replaces the row with the outcome', () => {
    const { db } = openTestDatabase();
    claimJobRun(db, run);
    recordJobRun(db, { ...run, status: 'failed', finishedAt: 1762122010, detail: 'socket gone' });
    recordJobRun(db, { ...run, status: 'succeeded', finishedAt: 1762122030, detail: null });
    expect(listJobRuns(db, { from: run.fireAt, to: run.fireAt })).toEqual([
      { ...run, status: 'succeeded', finishedAt: 1762122030, detail: null },
    ]);
  });

  test('an unknown status is rejected by the table', () => {
    const { db } = openTestDatabase();
    const insert = () =>
      db.run(
        `INSERT INTO job_runs (job_key, fire_at, kind, status) VALUES ('k', 1, 'prime', 'done')`,
      );
    let caught: unknown;
    try {
      insert();
    } catch (error) {
      caught = error;
    }
    const cause = caught instanceof Error ? caught.cause : undefined;
    expect(cause instanceof Error ? cause.message : cause).toBe(
      'CHECK constraint failed: job_runs_status',
    );
  });
});
