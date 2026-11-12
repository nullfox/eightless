import { DateTime } from 'luxon';
import { describe, expect, test } from 'vitest';
import { addPresenceEvent } from '../../src/db/repositories/presenceEvents.ts';
import { saveSchedules } from '../../src/db/repositories/schedules.ts';
import type { PlannedEvent } from '../../src/scheduling/events.ts';
import { buildNightOverlay } from '../../src/scheduling/overlay.ts';
import { createTestApi } from '../support/api.ts';
import { scheduleWeek } from '../support/scheduleFixtures.ts';

const HOUR = 3600;
const MINUTE = 60;
const WINDOW = { from: 0, to: 24 * HOUR };
const side = 'left' as const;

const on = (at: number, temperatureF: number): PlannedEvent => ({
  key: `on-${String(at)}`,
  at,
  kind: 'power-on',
  side,
  temperatureF,
});
const off = (at: number): PlannedEvent => ({
  key: `off-${String(at)}`,
  at,
  kind: 'power-off',
  side,
});
const step = (at: number, temperatureF: number): PlannedEvent => ({
  key: `step-${String(at)}`,
  at,
  kind: 'set-temperature',
  side,
  temperatureF,
});
const present = (timestamp: number, here: boolean) => ({ side, timestamp, present: here });

/** Scheduled on from hour 2 to hour 10 of a 24-hour window, 80°F then 72°F from hour 4. */
const schedule = [on(2 * HOUR, 80), step(4 * HOUR, 72), off(10 * HOUR)];

describe('buildNightOverlay', () => {
  test('a night slept as scheduled has no flags', () => {
    const overlay = buildNightOverlay({
      side,
      events: schedule,
      presence: [present(2 * HOUR + 5 * MINUTE, true), present(10 * HOUR, false)],
      window: WINDOW,
      now: 24 * HOUR,
    });
    expect(overlay.scheduledOn).toEqual([{ from: 2 * HOUR, to: 10 * HOUR }]);
    expect(overlay.steps).toEqual([
      { at: 2 * HOUR, temperatureF: 80 },
      { at: 4 * HOUR, temperatureF: 72 },
    ]);
    expect(overlay.inBed).toEqual([{ from: 2 * HOUR + 5 * MINUTE, to: 10 * HOUR }]);
    expect(overlay.flags).toEqual([]);
  });

  test('the bed on with nobody in it is flagged, with how long', () => {
    const overlay = buildNightOverlay({
      side,
      events: schedule,
      presence: [present(3 * HOUR + 25 * MINUTE, true), present(10 * HOUR, false)],
      window: WINDOW,
      now: 24 * HOUR,
    });
    expect(overlay.flags).toEqual([
      { kind: 'empty-while-on', from: 2 * HOUR, to: 3 * HOUR + 25 * MINUTE },
    ]);
  });

  test('still in bed after the schedule switched off is flagged', () => {
    const overlay = buildNightOverlay({
      side,
      events: schedule,
      presence: [present(2 * HOUR, true), present(10 * HOUR + 50 * MINUTE, false)],
      window: WINDOW,
      now: 24 * HOUR,
    });
    expect(overlay.flags).toEqual([
      { kind: 'in-bed-past-schedule', from: 10 * HOUR, to: 10 * HOUR + 50 * MINUTE },
    ]);
  });

  test('a short trip out of bed and a short overrun are not worth a flag', () => {
    const overlay = buildNightOverlay({
      side,
      events: schedule,
      presence: [
        present(2 * HOUR, true),
        present(6 * HOUR, false),
        present(6 * HOUR + 8 * MINUTE, true),
        present(10 * HOUR + 9 * MINUTE, false),
      ],
      window: WINDOW,
      now: 24 * HOUR,
    });
    expect(overlay.flags).toEqual([]);
  });

  test('tonight is only judged up to now', () => {
    const overlay = buildNightOverlay({
      side,
      events: schedule,
      presence: [],
      window: WINDOW,
      now: 3 * HOUR,
    });
    expect(overlay.flags).toEqual([{ kind: 'empty-while-on', from: 2 * HOUR, to: 3 * HOUR }]);
    expect(overlay.scheduledOn).toEqual([{ from: 2 * HOUR, to: 10 * HOUR }]);
  });

  test('a stay still going ends at now, and one that began before the window is cut to it', () => {
    const overlay = buildNightOverlay({
      side,
      events: schedule,
      presence: [present(-HOUR, true)],
      window: WINDOW,
      now: 5 * HOUR,
    });
    expect(overlay.inBed).toEqual([{ from: 0, to: 5 * HOUR }]);
    expect(overlay.flags).toEqual([]);
  });

  test('time in bed before the schedule ever switched on is not "past schedule"', () => {
    const overlay = buildNightOverlay({
      side,
      events: schedule,
      presence: [present(HOUR - 30 * MINUTE, true), present(3 * HOUR, false)],
      window: WINDOW,
      now: 24 * HOUR,
    });
    expect(overlay.flags.map((flag) => flag.kind)).not.toContain('in-bed-past-schedule');
  });

  test('a schedule with no power-off in the window runs to its end', () => {
    const overlay = buildNightOverlay({
      side,
      events: [on(22 * HOUR, 78)],
      presence: [present(22 * HOUR, true)],
      window: WINDOW,
      now: 24 * HOUR,
    });
    expect(overlay.scheduledOn).toEqual([{ from: 22 * HOUR, to: 24 * HOUR }]);
  });
});

describe('schedules.overlay', () => {
  const at = (wall: string) => DateTime.fromISO(wall, { zone: 'UTC' }).toSeconds();

  test('gives last night and tonight, each noon to noon, with who was in bed', async () => {
    const api = createTestApi({ now: at('2026-11-03T08:00') });
    saveSchedules(api.db, scheduleWeek());
    addPresenceEvent(api.db, { side: 'left', timestamp: at('2026-11-02T22:10'), present: true });
    addPresenceEvent(api.db, { side: 'left', timestamp: at('2026-11-03T06:40'), present: false });
    const [lastNight, tonight] = await api.caller().schedules.overlay({ side: 'left' });
    expect(lastNight?.window).toEqual({ from: at('2026-11-02T12:00'), to: at('2026-11-03T12:00') });
    expect(tonight?.window).toEqual({ from: at('2026-11-03T12:00'), to: at('2026-11-04T12:00') });
    expect(lastNight?.inBed).toEqual([
      { from: at('2026-11-02T22:10'), to: at('2026-11-03T06:40') },
    ]);
    expect(lastNight?.scheduledOn).toHaveLength(1);
    expect(tonight?.inBed).toEqual([]);
    expect(tonight?.flags).toEqual([]);
  });
});
