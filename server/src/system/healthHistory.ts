// The status page's last 24 hours. A health_checks row is written when a component changes
// status; the span between two rows keeps the earlier status. Time the server was not running is
// "unrecorded", found from the gaps between system samples (one every 10 minutes while it runs).
import type { Health, HealthHistory, HealthIncident, HealthSegment } from '@free-sleep/shared';
import type { Db } from '../db/connection.ts';
import {
  addHealthChecks,
  healthChecksAround,
  pruneHealthChecks,
  type HealthCheckRow,
} from '../db/repositories/healthChecks.ts';
import { systemSamplesBetween } from '../db/repositories/systemSamples.ts';
import { SAMPLE_INTERVAL_MS } from './samples.ts';

export const HEALTH_CHECK_INTERVAL_MS = 60 * 1000;
export const HISTORY_SECONDS = 24 * 60 * 60;
const RETENTION_SECONDS = 90 * 24 * 60 * 60;
/** Longer than this between two system samples means the server was down in between. */
const COVERAGE_GAP_SECONDS = SAMPLE_INTERVAL_MS / 1000 + 60;

type Span = { from: number; to: number };

/** The parts of [from, to] that no system sample vouches for. */
function uncoveredSpans(sampleTimes: readonly number[], from: number, to: number): Span[] {
  const edges = [from, ...sampleTimes.filter((at) => at > from && at < to), to];
  const gaps: Span[] = [];
  for (let index = 1; index < edges.length; index++) {
    const start = edges[index - 1] ?? from;
    const end = edges[index] ?? to;
    if (end - start > COVERAGE_GAP_SECONDS) gaps.push({ from: start, to: end });
  }
  return gaps;
}

/** One status span cut around the gaps, each gap becoming an 'unrecorded' span. */
function cutByGaps(segment: HealthSegment, gaps: readonly Span[]): HealthSegment[] {
  const pieces: HealthSegment[] = [];
  let cursor = segment.from;
  for (const gap of gaps) {
    if (gap.to <= cursor || gap.from >= segment.to) continue;
    const gapFrom = Math.max(gap.from, cursor);
    const gapTo = Math.min(gap.to, segment.to);
    if (gapFrom > cursor) pieces.push({ ...segment, from: cursor, to: gapFrom });
    pieces.push({ from: gapFrom, to: gapTo, status: 'unrecorded', message: '' });
    cursor = gapTo;
  }
  if (cursor < segment.to) pieces.push({ ...segment, from: cursor });
  return pieces;
}

/** Neighbouring spans with the same status and message become one. */
function merge(segments: readonly HealthSegment[]): HealthSegment[] {
  const merged: HealthSegment[] = [];
  for (const segment of segments) {
    const last = merged.at(-1);
    if (last?.status === segment.status && last.message === segment.message) last.to = segment.to;
    else merged.push({ ...segment });
  }
  return merged;
}

/** Pure: rows (oldest first, each component's last row before `from` included) to strips and incidents. */
export function buildHealthHistory(input: {
  rows: readonly HealthCheckRow[];
  sampleTimes: readonly number[];
  from: number;
  to: number;
}): HealthHistory {
  const { rows, sampleTimes, from, to } = input;
  const gaps = uncoveredSpans(sampleTimes, from, to);
  const names = [...new Set(rows.map((row) => row.component))];
  const strips = names.map((component) => {
    const own = rows.filter((row) => row.component === component);
    const segments: HealthSegment[] = [];
    const firstAt = own[0]?.at ?? to;
    if (firstAt > from)
      segments.push(...cutByGaps({ from, to: firstAt, status: 'unrecorded', message: '' }, gaps));
    own.forEach((row, index) => {
      const start = Math.max(row.at, from);
      const end = own[index + 1]?.at ?? to;
      if (end > start)
        segments.push(
          ...cutByGaps({ from: start, to: end, status: row.status, message: row.message }, gaps),
        );
    });
    return { component, segments: merge(segments) };
  });
  const incidents: HealthIncident[] = strips
    .flatMap((strip) =>
      strip.segments.flatMap((segment) =>
        segment.status === 'degraded' || segment.status === 'failed'
          ? [
              {
                component: strip.component,
                status: segment.status,
                message: segment.message,
                from: segment.from,
                to: segment.to === to ? null : segment.to,
              },
            ]
          : [],
      ),
    )
    .sort((first, second) => second.from - first.from);
  return { from, to, strips, incidents };
}

export function loadHealthHistory(db: Db, now: number): HealthHistory {
  const from = now - HISTORY_SECONDS;
  return buildHealthHistory({
    rows: healthChecksAround(db, { from, to: now }),
    sampleTimes: systemSamplesBetween(db, { from, to: now }).map((sample) => sample.at),
    from,
    to: now,
  });
}

export type HealthRecorder = { check: () => void; start: () => void; stop: () => void };

/** Checks health every minute and stores a row for each component that changed status. */
export function createHealthRecorder(deps: {
  db: Db;
  now: () => number;
  health: () => Health;
}): HealthRecorder {
  const last = new Map<string, string>();
  let timer: NodeJS.Timeout | undefined;
  const check = () => {
    const at = deps.now();
    const changed = deps
      .health()
      .components.filter((component) => last.get(component.name) !== component.status)
      .map((component) => ({
        at,
        component: component.name,
        status: component.status,
        message: component.message,
      }));
    addHealthChecks(deps.db, changed);
    for (const row of changed) last.set(row.component, row.status);
    pruneHealthChecks(deps.db, at - RETENTION_SECONDS);
  };
  // A timer has no caller to report to; a failed check is logged and the next one tries again.
  const checkAndLog = () => {
    try {
      check();
    } catch (error) {
      console.error('Health check failed:', error);
    }
  };
  return {
    check,
    start: () => {
      if (timer) return;
      checkAndLog();
      timer = setInterval(checkAndLog, HEALTH_CHECK_INTERVAL_MS);
    },
    stop: () => {
      clearInterval(timer);
      timer = undefined;
    },
  };
}
