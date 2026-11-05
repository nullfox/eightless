// Runs planned events. Each tick asks the planner for recent events and settles each one in the
// job_runs ledger: run, retried, skipped, superseded or missed (HANDOFF.md 7.3).
//
// Delivery: state events (power, temperature) are recorded after they succeed and retried each
// tick until their grace runs out. Everything else is claimed in the ledger before it runs, so it
// runs at most once (a reboot cannot loop). The runner never re-asserts state: after an event, a
// manual change stands until the next event.
import type { Schedules, Settings } from '@free-sleep/shared';
import type { Db } from '../db/connection.ts';
import {
  claimJobRun,
  getJobRun,
  recordJobRun,
  type JobRunStatus,
} from '../db/repositories/jobRuns.ts';
import { getMeta, setMeta } from '../db/repositories/kvMeta.ts';
import type { EventActions } from './actions.ts';
import { isSystemDateValid } from './clock.ts';
import {
  GRACE_SECONDS,
  MAX_GRACE_SECONDS,
  STATE_GROUP,
  type EventKind,
  type PlannedEvent,
} from './events.ts';
import { planEvents } from './planner.ts';

export type SchedulerContext = {
  settings: Settings;
  schedules: Schedules;
  biometricsEnabled: boolean;
};

export type SchedulerHealth = {
  clock: 'unknown' | 'valid' | 'invalid';
  /** The last tick that threw before settling its events, if the latest tick did. */
  tickError: string | undefined;
  /** Latest outcome per kind of event. */
  kinds: Partial<Record<EventKind, { status: JobRunStatus; at: number; detail: string | null }>>;
};

/** Python jobs take minutes; they run without holding up the tick. */
const BACKGROUND_KINDS: ReadonlySet<EventKind> = new Set(['analyze-sleep', 'calibrate']);

export class SchedulerRunner {
  private readonly db: Db;
  private readonly now: () => number;
  private readonly actions: EventActions;
  private readonly loadContext: () => SchedulerContext;
  private readonly background = new Set<Promise<void>>();
  private readonly state: SchedulerHealth = { clock: 'unknown', tickError: undefined, kinds: {} };
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  constructor(options: {
    db: Db;
    now: () => number;
    actions: EventActions;
    loadContext: () => SchedulerContext;
  }) {
    this.db = options.db;
    this.now = options.now;
    this.actions = options.actions;
    this.loadContext = options.loadContext;
  }

  health(): SchedulerHealth {
    return this.state;
  }

  /** Settings or schedules were saved: never run events at or before now (P4-4). */
  markEdited(): void {
    setMeta(this.db, 'scheduler_not_before', String(this.now()));
  }

  /** Resolves when background jobs started so far have finished (tests, shutdown). */
  async drainBackground(): Promise<void> {
    await Promise.all(this.background);
  }

  async tick(): Promise<void> {
    const now = this.now();
    if (!isSystemDateValid(now)) {
      this.state.clock = 'invalid';
      return;
    }
    this.state.clock = 'valid';

    const stored = getMeta(this.db, 'scheduler_not_before');
    let notBefore = stored === undefined ? undefined : Number(stored);
    if (notBefore === undefined) {
      // First start: nothing before now is owed.
      setMeta(this.db, 'scheduler_not_before', String(now));
      notBefore = now;
    }

    const events = planEvents({
      ...this.loadContext(),
      from: Math.max(notBefore, now - MAX_GRACE_SECONDS),
      to: now,
    });
    const due: PlannedEvent[] = [];
    for (const event of events) {
      const existing = getJobRun(this.db, event.key, event.at);
      const retryable = existing?.status === 'failed' && STATE_GROUP[event.kind] !== undefined;
      if (existing && !retryable) continue;
      if (now - event.at > GRACE_SECONDS[event.kind]) {
        this.record(
          event,
          'missed',
          existing?.startedAt ?? null,
          now,
          existing
            ? `last attempt failed: ${existing.detail ?? ''}`
            : 'not run within its grace period',
        );
        continue;
      }
      due.push(event);
    }

    // After downtime only the latest state event per side and group applies (events are in time order).
    const latestInGroup = new Map<string, PlannedEvent>();
    for (const event of due) {
      const group = STATE_GROUP[event.kind];
      if (group !== undefined && 'side' in event)
        latestInGroup.set(`${event.side}:${group}`, event);
    }
    for (const event of due) {
      const group = STATE_GROUP[event.kind];
      const latest =
        group !== undefined && 'side' in event
          ? latestInGroup.get(`${event.side}:${group}`)
          : event;
      if (latest !== undefined && latest !== event) {
        this.record(event, 'superseded', null, now, `superseded by ${latest.key}`);
        continue;
      }
      await this.execute(event, now);
    }
  }

  /** Ticks every `intervalMs` until stop(). A tick that throws is reported in health(). */
  start(intervalMs: number): void {
    if (this.running) return;
    this.running = true;
    const loop = async () => {
      try {
        await this.tick();
        this.state.tickError = undefined;
      } catch (error) {
        this.state.tickError = error instanceof Error ? error.message : String(error);
      }
      if (this.running) this.timer = setTimeout(() => void loop(), intervalMs);
    };
    void loop();
  }

  stop(): void {
    this.running = false;
    clearTimeout(this.timer);
  }

  private async execute(event: PlannedEvent, now: number): Promise<void> {
    const atMostOnce = STATE_GROUP[event.kind] === undefined;
    if (
      atMostOnce &&
      !claimJobRun(this.db, {
        jobKey: event.key,
        fireAt: event.at,
        kind: event.kind,
        startedAt: now,
      })
    ) {
      return;
    }
    const attempt = async () => {
      try {
        const outcome = await this.actions.run(event, now);
        this.record(
          event,
          outcome.status,
          now,
          this.now(),
          outcome.status === 'skipped' ? outcome.detail : null,
        );
      } catch (error) {
        this.record(
          event,
          'failed',
          now,
          this.now(),
          error instanceof Error ? error.message : String(error),
        );
      }
    };
    if (!BACKGROUND_KINDS.has(event.kind)) {
      await attempt();
      return;
    }
    const job = attempt().finally(() => this.background.delete(job));
    this.background.add(job);
  }

  private record(
    event: PlannedEvent,
    status: JobRunStatus,
    startedAt: number | null,
    finishedAt: number,
    detail: string | null,
  ) {
    recordJobRun(this.db, {
      jobKey: event.key,
      fireAt: event.at,
      kind: event.kind,
      status,
      startedAt,
      finishedAt,
      detail,
    });
    this.state.kinds[event.kind] = { status, at: event.at, detail };
  }
}
