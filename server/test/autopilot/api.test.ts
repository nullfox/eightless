import { DEFAULT_SIDE_AUTOPILOT_CONFIG } from '@free-sleep/shared';
import { TRPCError } from '@trpc/server';
import { DateTime } from 'luxon';
import { describe, expect, test } from 'vitest';
import { morningBrief, nightSummary } from '../../src/autopilot/brief.ts';
import { replayNights } from '../../src/autopilot/backtest.ts';
import { recordDecision, saveAutopilotConfig } from '../../src/db/repositories/autopilot.ts';
import { addPresenceEvent } from '../../src/db/repositories/presenceEvents.ts';
import { getSchedules, saveSchedules } from '../../src/db/repositories/schedules.ts';
import { getSettings } from '../../src/db/repositories/settings.ts';
import { sleepRecords, vitals } from '../../src/db/schema.ts';
import { INITIAL_STATE } from '../../src/autopilot/decide.ts';
import { createTestApi } from '../support/api.ts';
import { night, scheduleWeek } from '../support/scheduleFixtures.ts';

const at = (wall: string) => DateTime.fromISO(wall, { zone: 'UTC' }).toSeconds();
const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return 'resolved';
  } catch (error) {
    return error instanceof TRPCError ? error.code : String(error);
  }
};

describe('autopilot router', () => {
  test('off by default; setConfig validates and saves; writes need authorization', async () => {
    const api = createTestApi();
    expect((await api.caller().autopilot.getConfig()).left.mode).toBe('off');
    const saved = await api.caller().autopilot.setConfig({
      side: 'left',
      config: { ...DEFAULT_SIDE_AUTOPILOT_CONFIG, mode: 'active' },
    });
    expect(saved.mode).toBe('active');
    expect(
      await codeOf(
        api.caller().autopilot.setConfig({
          side: 'left',
          config: { ...DEFAULT_SIDE_AUTOPILOT_CONFIG, maxDeltaF: 9 },
        }),
      ),
    ).toBe('BAD_REQUEST');
    expect(
      await codeOf(
        api
          .caller(false)
          .autopilot.setConfig({ side: 'left', config: DEFAULT_SIDE_AUTOPILOT_CONFIG }),
      ),
    ).toBe('UNAUTHORIZED');
  });

  test('tonight says who controls the side, from the device and the latest decision', async () => {
    const api = createTestApi({ now: at('2026-11-02T23:00') });
    expect((await api.caller().autopilot.tonight({ side: 'left' })).controller).toEqual({
      kind: 'unknown',
    });
    await api.monitor.pollOnce();
    expect((await api.caller().autopilot.tonight({ side: 'left' })).controller).toEqual({
      kind: 'idle',
      reason: 'off',
    });
  });

  test("backtest replays the last nights with this side's own limits, whatever its mode", async () => {
    const api = createTestApi({ now: at('2026-11-03T08:00') });
    saveSchedules(api.db, scheduleWeek());
    addPresenceEvent(api.db, { side: 'left', timestamp: at('2026-11-02T22:00'), present: true });
    addPresenceEvent(api.db, { side: 'left', timestamp: at('2026-11-03T06:50'), present: false });
    await api.caller().autopilot.setConfig({
      side: 'left',
      config: {
        ...DEFAULT_SIDE_AUTOPILOT_CONFIG,
        profile: 'standard',
        maxDeltaF: 1,
        rules: { phaseCurve: true, elevatedHeartRate: true, preWake: false },
      },
    });
    const nights = await api.caller().autopilot.backtest({ side: 'left', nights: 2 });
    expect(nights.map((entry) => [entry.night, entry.inBed])).toEqual([
      ['2026-11-01', false],
      ['2026-11-02', true],
    ]);
    const replayed = nights[1];
    expect(replayed?.changes.length).toBeGreaterThan(0);
    expect(replayed?.minOffsetF).toBeGreaterThanOrEqual(-1);
    expect(replayed?.maxOffsetF).toBeLessThanOrEqual(1);
    expect(await codeOf(api.caller().autopilot.backtest({ side: 'left', nights: 6 }))).toBe(
      'BAD_REQUEST',
    );
  });

  test('pause tonight lasts until the alarm; resume clears it', async () => {
    const api = createTestApi({ now: at('2026-11-02T23:00') });
    saveSchedules(api.db, scheduleWeek());
    expect((await api.caller().autopilot.pauseTonight({ side: 'left' })).pausedUntil).toBe(
      at('2026-11-03T07:00'),
    );
    expect((await api.caller().autopilot.resume({ side: 'left' })).pausedUntil).toBe(0);
  });

  test("tonight gives the schedule value now and the night's decisions", async () => {
    const api = createTestApi({ now: at('2026-11-02T23:00') });
    saveSchedules(api.db, scheduleWeek());
    const tonight = await api.caller().autopilot.tonight({ side: 'left' });
    expect(tonight.baselineF).toBe(78);
    expect(tonight.decisions).toEqual([]);
  });
});

function seedNight(
  api: ReturnType<typeof createTestApi>,
  options: { autopilot: 'off' | 'manual' },
) {
  saveSchedules(api.db, scheduleWeek(night({ temperatures: { '22:00': 78 } })));
  api.db
    .insert(sleepRecords)
    .values({
      side: 'left',
      enteredBedAt: at('2026-11-02T22:10'),
      leftBedAt: at('2026-11-03T06:40'),
      sleepPeriodSeconds: 30_600,
      timesExitedBed: 1,
      presentIntervals: '[]',
      notPresentIntervals: '[]',
    })
    .run();
  for (const [index, heartRate] of [58, 60, 62, 56].entries()) {
    api.db
      .insert(vitals)
      .values({
        side: 'left',
        timestamp: at('2026-11-02T23:00') + index * 300,
        heartRate,
        hrv: 40 + index * 2,
        breathingRate: 14,
      })
      .run();
  }
  if (options.autopilot === 'manual') {
    saveAutopilotConfig(api.db, 'left', { ...DEFAULT_SIDE_AUTOPILOT_CONFIG, mode: 'active' });
    const row = {
      side: 'left' as const,
      baselineF: 78,
      deviceCurrentF: 79,
      reactiveOffsetF: 0,
      preWakeOffsetF: 0,
      error: null,
      inputs: {},
      state: INITIAL_STATE,
    };
    recordDecision(api.db, {
      ...row,
      decidedAt: at('2026-11-02T22:30'),
      deviceTargetF: 78,
      phaseOffsetF: -1,
      offsetF: -1,
      newTargetF: 77,
      kind: 'set-target',
      reason: 'phase-curve',
      applied: true,
      dryRun: false,
    });
    recordDecision(api.db, {
      ...row,
      decidedAt: at('2026-11-03T02:00'),
      deviceTargetF: 80,
      phaseOffsetF: 0,
      offsetF: 0,
      newTargetF: null,
      kind: 'suspended',
      reason: 'manual-override',
      applied: false,
      dryRun: false,
    });
  }
}

describe('morning brief', () => {
  const display = { timeZone: 'UTC', temperatureFormat: 'fahrenheit' as const };

  test('a night with Autopilot off', () => {
    const api = createTestApi({ now: at('2026-11-03T08:00') });
    seedNight(api, { autopilot: 'off' });
    const summary = nightSummary(
      {
        db: api.db,
        now: api.clock.now,
        context: { settings: getSettings(api.db), schedules: getSchedules(api.db) },
      },
      'left',
    );
    expect(morningBrief(summary, display)).toEqual([
      'In bed 22:10-06:40 (8h 30m), out of bed 1 time.',
      'Heart rate averaged 59 bpm over 4 readings; HRV averaged 43 ms over 4 readings.',
      'Schedule: on at 21:30 at 80°F, then 78°F at 22:00.',
      'Autopilot was off.',
    ]);
  });

  test('a night with a manual override', () => {
    const api = createTestApi({ now: at('2026-11-03T08:00') });
    seedNight(api, { autopilot: 'manual' });
    const summary = nightSummary(
      {
        db: api.db,
        now: api.clock.now,
        context: { settings: getSettings(api.db), schedules: getSchedules(api.db) },
      },
      'left',
    );
    expect(morningBrief(summary, display).slice(3)).toEqual([
      'Autopilot made 1 change: 22:30 to 77°F (night-phase curve).',
      'Autopilot was suspended: a manual change from 02:00.',
    ]);
  });

  test('a night with no data', () => {
    const api = createTestApi({ now: at('2026-11-03T08:00') });
    const summary = nightSummary(
      {
        db: api.db,
        now: api.clock.now,
        context: { settings: getSettings(api.db), schedules: getSchedules(api.db) },
      },
      'left',
    );
    expect(morningBrief(summary, display)).toEqual([
      'No sleep record for last night.',
      'No heart-rate readings.',
      'Autopilot was off.',
    ]);
  });

  test('the brief never mentions sleep stages', () => {
    const api = createTestApi({ now: at('2026-11-03T08:00') });
    seedNight(api, { autopilot: 'manual' });
    const summary = nightSummary(
      {
        db: api.db,
        now: api.clock.now,
        context: { settings: getSettings(api.db), schedules: getSchedules(api.db) },
      },
      'left',
    );
    expect(morningBrief(summary, display).join(' ')).not.toMatch(
      /\b(REM|deep|light sleep|stage)\b/i,
    );
  });
});

describe('replay', () => {
  test('replays a stored night and stays within the profile bound', () => {
    const api = createTestApi();
    saveSchedules(api.db, scheduleWeek());
    addPresenceEvent(api.db, { side: 'left', timestamp: at('2026-11-02T22:00'), present: true });
    addPresenceEvent(api.db, { side: 'left', timestamp: at('2026-11-03T06:50'), present: false });
    const [replayed] = replayNights(api.db, {
      side: 'left',
      from: '2026-11-02',
      to: '2026-11-02',
      profile: 'standard',
    });
    expect(replayed?.night).toBe('2026-11-02');
    expect(replayed?.changes.length).toBeGreaterThan(0);
    expect(replayed?.minOffsetF).toBeGreaterThanOrEqual(-3);
    expect(replayed?.maxOffsetF).toBeLessThanOrEqual(3);
  });
});
