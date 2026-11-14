// One night, schedule against what happened: when the side was scheduled on, the temperature
// steps, when someone was in bed, and the two mismatches worth a line: the bed was on with
// nobody in it, and someone was still in bed after the schedule switched it off.
import type { NightOverlay, Side } from '@free-sleep/shared';
import type { PresenceEvent } from '../db/repositories/presenceEvents.ts';
import type { PlannedEvent } from './events.ts';

type Span = { from: number; to: number };

/** Shorter gaps and overruns (a bathroom trip, a late switch-off) are not worth a line. */
const MIN_FLAG_SECONDS = 10 * 60;

/** The parts of `span` inside `window` and before `now` (the future has not happened yet). */
function clip(span: Span, window: Span, now: number): Span | undefined {
  const from = Math.max(span.from, window.from);
  const to = Math.min(span.to, window.to, now);
  return to > from ? { from, to } : undefined;
}

/** `span` minus `holes`, both sorted; the pieces of it nobody covers. */
function subtract(span: Span, holes: readonly Span[]): Span[] {
  const pieces: Span[] = [];
  let cursor = span.from;
  for (const hole of holes) {
    if (hole.to <= cursor || hole.from >= span.to) continue;
    if (hole.from > cursor) pieces.push({ from: cursor, to: hole.from });
    cursor = Math.max(cursor, hole.to);
  }
  if (cursor < span.to) pieces.push({ from: cursor, to: span.to });
  return pieces;
}

/** Presence transitions to the spans someone was in bed. A stay still going ends at `now`. */
function inBedSpans(presence: readonly PresenceEvent[], now: number): Span[] {
  const spans: Span[] = [];
  let since: number | undefined;
  for (const event of presence) {
    if (event.present) since ??= event.timestamp;
    else if (since !== undefined) {
      spans.push({ from: since, to: event.timestamp });
      since = undefined;
    }
  }
  if (since !== undefined) spans.push({ from: since, to: now });
  return spans;
}

/**
 * Pure. `events` are one side's planned events (the planner's) around the window and `presence`
 * its transitions, both oldest first. Nothing after `now` is judged.
 */
export function buildNightOverlay(input: {
  side: Side;
  events: readonly PlannedEvent[];
  presence: readonly PresenceEvent[];
  window: Span;
  now: number;
}): NightOverlay {
  const { side, events, presence, window, now } = input;

  const scheduledOn: Span[] = [];
  const steps: NightOverlay['steps'] = [];
  let onSince: number | undefined;
  for (const event of events) {
    if (event.kind === 'power-on') {
      onSince ??= event.at;
      steps.push({ at: event.at, temperatureF: event.temperatureF });
    } else if (event.kind === 'set-temperature' && onSince !== undefined) {
      steps.push({ at: event.at, temperatureF: event.temperatureF });
    } else if (event.kind === 'power-off' && onSince !== undefined) {
      scheduledOn.push({ from: onSince, to: event.at });
      onSince = undefined;
    }
  }
  // Scheduled on at the window's end with no switch-off inside it.
  if (onSince !== undefined) scheduledOn.push({ from: onSince, to: window.to });

  const inBed = inBedSpans(presence, now);
  const flags: NightOverlay['flags'] = [];
  for (const span of scheduledOn) {
    const judged = clip(span, window, now);
    if (!judged) continue;
    for (const empty of subtract(judged, inBed))
      if (empty.to - empty.from >= MIN_FLAG_SECONDS)
        flags.push({ kind: 'empty-while-on', ...empty });
  }
  // Time in bed outside every scheduled span, once a scheduled span has ended.
  for (const stay of inBed) {
    for (const piece of subtract(stay, scheduledOn)) {
      const judged = clip(piece, window, now);
      if (
        judged &&
        judged.to - judged.from >= MIN_FLAG_SECONDS &&
        scheduledOn.some((span) => span.to <= judged.from)
      )
        flags.push({ kind: 'in-bed-past-schedule', ...judged });
    }
  }

  return {
    side,
    window,
    scheduledOn: scheduledOn.flatMap((span) => clip(span, window, window.to) ?? []),
    steps: steps.filter((step) => step.at >= window.from && step.at <= window.to),
    inBed: inBed.flatMap((span) => clip(span, window, now) ?? []),
    flags: flags.sort((first, second) => first.from - second.from),
  };
}
