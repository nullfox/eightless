// Polls the driver and turns status snapshots into events: every status, plus a gesture event
// whenever a side's tap counter changes from the previous poll.
import { GestureSchema, type Gesture, type Side } from '@free-sleep/shared';
import type { PodDriver, PodStatus } from './podDriver.ts';

export type MonitorEvent =
  { kind: 'status'; status: PodStatus } | { kind: 'gesture'; side: Side; gesture: Gesture };

export type MonitorState =
  | { kind: 'starting' }
  | { kind: 'healthy'; since: number; lastPollAt: number }
  | { kind: 'failed'; since: number; reason: string };

/** Tap counters that changed between two polls. No previous counters means no gestures. */
export function changedGestures(
  previous: PodStatus | undefined,
  next: PodStatus,
): { side: Side; gesture: Gesture }[] {
  const changes: { side: Side; gesture: Gesture }[] = [];
  for (const side of ['left', 'right'] as const) {
    const before = previous?.[side].taps;
    const after = next[side].taps;
    if (!before || !after) continue;
    for (const gesture of GestureSchema.options) {
      if (before[gesture] !== after[gesture]) changes.push({ side, gesture });
    }
  }
  return changes;
}

export class DriverMonitor {
  private readonly driver: PodDriver;
  private readonly intervalMs: (status: PodStatus | undefined) => number;
  private readonly now: () => number;
  private readonly listeners = new Set<(event: MonitorEvent) => void>();
  private latestStatus: PodStatus | undefined;
  private currentState: MonitorState = { kind: 'starting' };
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  private failedPolls = 0;

  constructor(options: {
    driver: PodDriver;
    /** Delay before the next poll, given the latest status (undefined before the first). */
    intervalMs: (status: PodStatus | undefined) => number;
    now: () => number;
  }) {
    this.driver = options.driver;
    this.intervalMs = options.intervalMs;
    this.now = options.now;
  }

  subscribe(listener: (event: MonitorEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  latest(): PodStatus | undefined {
    return this.latestStatus;
  }

  state(): MonitorState {
    return this.currentState;
  }

  /** Status reads that failed since start(). */
  failedPollCount(): number {
    return this.failedPolls;
  }

  /** One poll: reads status and emits events. Throws if the driver does. */
  async pollOnce(): Promise<void> {
    const status = await this.driver.getStatus();
    const gestures = changedGestures(this.latestStatus, status);
    this.latestStatus = status;
    const now = this.now();
    this.currentState = {
      kind: 'healthy',
      since: this.currentState.kind === 'healthy' ? this.currentState.since : now,
      lastPollAt: now,
    };
    this.emit({ kind: 'status', status });
    for (const { side, gesture } of gestures) this.emit({ kind: 'gesture', side, gesture });
  }

  /** Polls until stop(). A failed poll is recorded in state() and retried at the next interval. */
  start(): void {
    if (this.running) return;
    this.running = true;
    const loop = async () => {
      try {
        await this.pollOnce();
      } catch (error) {
        this.failedPolls++;
        this.currentState = {
          kind: 'failed',
          since: this.now(),
          reason: error instanceof Error ? error.message : String(error),
        };
      }
      if (this.running)
        this.timer = setTimeout(() => void loop(), this.intervalMs(this.latestStatus));
    };
    void loop();
  }

  stop(): void {
    this.running = false;
    clearTimeout(this.timer);
  }

  private emit(event: MonitorEvent): void {
    for (const listener of this.listeners) listener(event);
  }
}
