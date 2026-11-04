// Run with Node 24: node --test tests/scheduling.test.mjs
// The other cases moved to shared/test/scheduleTiming.test.ts (P1-5). This DST case tests
// node-schedule's recurrence; the P4 planner replaces it, then this file is deleted.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { getDayIndexForSchedule } from '../server/legacy/src/jobs/scheduleTiming.ts';

const requireServer = createRequire(new URL('../server/legacy/package.json', import.meta.url));
const { RecurrenceRule } = requireServer('node-schedule');

test('14-hour schedules recur at the configured local time across DST and week rollover', () => {
  const cases = [
    ['2026-03-08T07:15:00Z', '2026-03-08T20:15:00.000Z'], // Spring forward: 13 elapsed hours.
    ['2026-11-01T06:15:00Z', '2026-11-01T21:15:00.000Z'], // Fall back: 15 elapsed hours.
    ['2026-10-04T06:15:00Z', '2026-10-04T20:15:00.000Z'],
  ];

  for (const [start, expected] of cases) {
    const rule = new RecurrenceRule();
    rule.dayOfWeek = getDayIndexForSchedule('saturday', '13:15', '23:15');
    rule.hour = 13;
    rule.minute = 15;
    rule.tz = 'America/Los_Angeles';
    assert.equal(rule.nextInvocationDate(new Date(start)).toISOString(), expected);
  }
});
