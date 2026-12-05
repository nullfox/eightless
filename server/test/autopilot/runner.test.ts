import {
  DEFAULT_SIDE_AUTOPILOT_CONFIG,
  type SideAutopilotConfig,
  type Side,
} from '@free-sleep/shared';
import { DateTime } from 'luxon';
import { describe, expect, test } from 'vitest';
import { AutopilotRunner, manualHoldUntil } from '../../src/autopilot/runner.ts';
import { initializeDatabase } from '../../src/db/initialize.ts';
import { listDecisions, saveAutopilotConfig } from '../../src/db/repositories/autopilot.ts';
import { addPresenceEvent } from '../../src/db/repositories/presenceEvents.ts';
import { getSchedules, saveSchedules } from '../../src/db/repositories/schedules.ts';
import { getSettings, saveSettings } from '../../src/db/repositories/settings.ts';
import { createDeviceService } from '../../src/device/deviceService.ts';
import { FakeDriver } from '../../src/driver/fake/fakeDriver.ts';
import { night, scheduleWeek } from '../support/scheduleFixtures.ts';
import { openTestDatabase } from '../support/database.ts';

const at = (wall: string) => DateTime.fromISO(wall, { zone: 'UTC' }).toSeconds();

/** Fails the next `failures` target changes; everything else as FakeDriver. */
class FlakyDriver extends FakeDriver {
  targetFailures = 0;
  override async setTargetTemperature(side: Side, temperatureF: number): Promise<void> {
    if (this.targetFailures > 0) {
      this.targetFailures--;
      throw new Error('Franken did not connect');
    }
    await super.setTargetTemperature(side, temperatureF);
  }
}

async function setup(options: { config?: Partial<SideAutopilotConfig>; now?: string } = {}) {
  const clock = { now: at(options.now ?? '2026-11-02T22:30') };
  const { db } = openTestDatabase();
  initializeDatabase({ db, dataFolder: '/nonexistent', now: new Date(), newUserId: 'user' });
  saveSchedules(db, scheduleWeek(night({ temperatures: { '22:00': 78, '02:30': 74 } })));
  saveAutopilotConfig(db, 'left', {
    ...DEFAULT_SIDE_AUTOPILOT_CONFIG,
    mode: 'active',
    profile: 'standard',
    maxDeltaF: 3,
    ...options.config,
  });
  const driver = new FlakyDriver(() => clock.now);
  await driver.setPower('left', true);
  await driver.setTargetTemperature('left', 78);
  driver.calls.length = 0;
  addPresenceEvent(db, { side: 'left', timestamp: at('2026-11-02T22:00'), present: true });
  const alarms = { vibrating: false, isVibrating: () => alarms.vibrating };
  const runner = new AutopilotRunner({
    db,
    driver,
    deviceService: createDeviceService({ driver, getSettings: () => getSettings(db) }),
    alarms,
    now: () => clock.now,
    loadContext: () => ({ settings: getSettings(db), schedules: getSchedules(db) }),
  });
  const evaluateAt = async (wall: string) => {
    clock.now = at(wall);
    await runner.evaluate('left');
  };
  const decisions = () => listDecisions(db, 'left', { from: 0, to: Number.MAX_SAFE_INTEGER });
  const targetCalls = () => driver.calls.filter((call) => call.method === 'setTargetTemperature');
  return { db, clock, driver, runner, alarms, evaluateAt, decisions, targetCalls };
}

describe('AutopilotRunner', () => {
  test('early in the night it cools one step, and records the decision with the bed temperature', async () => {
    const autopilot = await setup();
    await autopilot.evaluateAt('2026-11-02T22:30');
    expect(autopilot.targetCalls()).toEqual([
      { method: 'setTargetTemperature', side: 'left', temperatureF: 77 },
    ]);
    expect(autopilot.decisions()).toMatchObject([
      {
        kind: 'set-target',
        reason: 'phase-curve',
        baselineF: 78,
        deviceTargetF: 78,
        deviceCurrentF: 80,
        newTargetF: 77,
        applied: true,
        phaseOffsetF: -2,
      },
    ]);
  });

  test('off by default: no rows, no changes', async () => {
    const autopilot = await setup({ config: { mode: 'off' } });
    await autopilot.evaluateAt('2026-11-02T22:30');
    expect(autopilot.decisions()).toEqual([]);
    expect(autopilot.targetCalls()).toEqual([]);
  });

  test.each([
    [
      'powered-off',
      async (autopilot: Awaited<ReturnType<typeof setup>>) =>
        autopilot.driver.setPower('left', false),
    ],
    [
      'away',
      (autopilot: Awaited<ReturnType<typeof setup>>) => {
        const settings = getSettings(autopilot.db);
        settings.left.awayMode = true;
        saveSettings(autopilot.db, settings);
        return Promise.resolve();
      },
    ],
    [
      'alarm-active',
      (autopilot: Awaited<ReturnType<typeof setup>>) => {
        autopilot.alarms.vibrating = true;
        return Promise.resolve();
      },
    ],
    [
      'priming',
      async (autopilot: Awaited<ReturnType<typeof setup>>) => {
        await autopilot.driver.prime();
        // Priming can move the target; that must not read as a manual change either.
        await autopilot.driver.setTargetTemperature('left', 90);
      },
    ],
    [
      'schedule-override',
      (autopilot: Awaited<ReturnType<typeof setup>>) => {
        const settings = getSettings(autopilot.db);
        settings.left.scheduleOverrides.temperatureSchedules = { disabled: true, expiresAt: '' };
        saveSettings(autopilot.db, settings);
        return Promise.resolve();
      },
    ],
  ] as const)('safety 3: %s suspends Autopilot and nothing is applied', async (reason, arrange) => {
    const autopilot = await setup();
    await arrange(autopilot);
    autopilot.driver.calls.length = 0;
    await autopilot.evaluateAt('2026-11-02T22:30');
    expect(autopilot.decisions()).toMatchObject([{ kind: 'suspended', reason, applied: false }]);
    expect(autopilot.targetCalls()).toEqual([]);
  });

  test('safety 8: nothing runs before the clock is set', async () => {
    const autopilot = await setup({ now: '2010-01-01T22:30' });
    // In bed, on schedule, early night: everything else says "cool one step".
    addPresenceEvent(autopilot.db, {
      side: 'left',
      timestamp: at('2010-01-01T22:00'),
      present: true,
    });
    await autopilot.evaluateAt('2010-01-01T22:30');
    expect(autopilot.decisions()).toMatchObject([{ kind: 'suspended', reason: 'clock-not-set' }]);
    expect(autopilot.targetCalls()).toEqual([]);
  });

  test('safety 4: a +2 °F manual change at 02:00 holds Autopilot off until 03:00', async () => {
    const autopilot = await setup();
    await autopilot.evaluateAt('2026-11-02T22:30');
    await autopilot.driver.setTargetTemperature('left', 79); // the user, 2 °F above Autopilot's 77
    autopilot.driver.calls.length = 0;
    await autopilot.evaluateAt('2026-11-03T02:00');
    await autopilot.evaluateAt('2026-11-03T02:35');
    await autopilot.evaluateAt('2026-11-03T02:55');
    expect(autopilot.targetCalls()).toEqual([]);
    expect(
      autopilot
        .decisions()
        .slice(1)
        .map((row) => row.reason),
    ).toEqual(['manual-override', 'manual-override', 'manual-override']);
    await autopilot.evaluateAt('2026-11-03T03:05');
    expect(autopilot.targetCalls()).toHaveLength(1);
  });

  test('the hold after a manual change is the one the side chose', async () => {
    const autopilot = await setup({ config: { manualHold: '15m' } });
    await autopilot.evaluateAt('2026-11-02T22:30');
    await autopilot.driver.setTargetTemperature('left', 79);
    autopilot.driver.calls.length = 0;
    await autopilot.evaluateAt('2026-11-03T02:00');
    await autopilot.evaluateAt('2026-11-03T02:10');
    expect(autopilot.targetCalls()).toEqual([]);
    expect(
      autopilot
        .decisions()
        .slice(1)
        .map((row) => row.reason),
    ).toEqual(['manual-override', 'manual-override']);
    await autopilot.evaluateAt('2026-11-03T02:20');
    expect(autopilot.decisions().at(-1)?.reason).not.toBe('manual-override');
  });

  test('manualHoldUntil: minutes are exact, the last choice waits for the schedule', () => {
    const now = 1_000_000;
    expect(manualHoldUntil('15m', now, now + 10 * 3600)).toBe(now + 900);
    expect(manualHoldUntil('2h', now, now + 600)).toBe(now + 7200);
    expect(manualHoldUntil('until-schedule-change', now, now + 3 * 3600)).toBe(now + 3 * 3600);
    expect(manualHoldUntil('until-schedule-change', now, now + 600)).toBe(now + 3600);
    expect(manualHoldUntil('until-schedule-change', now, undefined)).toBe(now + 3600);
  });

  test('safety 6: a driver failure is recorded with the intended target, and the next evaluation retries', async () => {
    const autopilot = await setup();
    autopilot.driver.targetFailures = 1;
    await autopilot.evaluateAt('2026-11-02T22:30');
    expect(autopilot.decisions()).toMatchObject([
      { kind: 'set-target', newTargetF: 77, applied: false, error: 'Franken did not connect' },
    ]);
    expect(autopilot.runner.health().left?.error).toBe('Franken did not connect');
    await autopilot.evaluateAt('2026-11-02T22:35');
    expect(autopilot.decisions()[1]).toMatchObject({ newTargetF: 77, applied: true });
  });

  test('safety 5: turned off, it puts back the schedule value only if it set the current one', async () => {
    const autopilot = await setup();
    await autopilot.evaluateAt('2026-11-02T22:30');
    saveAutopilotConfig(autopilot.db, 'left', { ...DEFAULT_SIDE_AUTOPILOT_CONFIG, mode: 'off' });
    await autopilot.evaluateAt('2026-11-02T22:35');
    expect(autopilot.targetCalls().at(-1)).toEqual({
      method: 'setTargetTemperature',
      side: 'left',
      temperatureF: 78,
    });
    expect(autopilot.decisions().at(-1)).toMatchObject({
      reason: 'restore-baseline',
      newTargetF: 78,
    });
    await autopilot.driver.setTargetTemperature('left', 75); // the user's own setting
    const calls = autopilot.targetCalls().length;
    await autopilot.evaluateAt('2026-11-02T22:40');
    expect(autopilot.targetCalls()).toHaveLength(calls);
  });

  test('safety 5: with no memory of an offset, a user setting is never touched', async () => {
    const autopilot = await setup({ config: { mode: 'off' } });
    await autopilot.driver.setTargetTemperature('left', 75);
    autopilot.driver.calls.length = 0;
    await autopilot.evaluateAt('2026-11-02T22:30');
    expect(autopilot.targetCalls()).toEqual([]);
  });

  test('pause tonight suspends until the given time', async () => {
    const autopilot = await setup({ config: { pausedUntil: at('2026-11-03T08:00') } });
    await autopilot.evaluateAt('2026-11-02T22:30');
    expect(autopilot.decisions()).toMatchObject([{ kind: 'suspended', reason: 'paused' }]);
  });
  describe('dry run', () => {
    test('decides and records, but sends nothing to the Pod', async () => {
      const autopilot = await setup({ config: { mode: 'dry-run' } });
      await autopilot.evaluateAt('2026-11-02T22:30');
      expect(autopilot.targetCalls()).toEqual([]);
      expect(autopilot.decisions()).toMatchObject([
        {
          kind: 'set-target',
          reason: 'phase-curve',
          newTargetF: 77,
          deviceTargetF: 78,
          applied: false,
          dryRun: true,
          error: null,
        },
      ]);
    });

    test('goes on as if the bed had followed, without mistaking that for a manual change', async () => {
      const autopilot = await setup({ config: { mode: 'dry-run' } });
      await autopilot.evaluateAt('2026-11-02T22:30');
      await autopilot.evaluateAt('2026-11-02T22:50');
      await autopilot.evaluateAt('2026-11-02T23:10');
      const rows = autopilot.decisions();
      expect(rows.map((row) => row.kind)).toEqual(['set-target', 'set-target', 'no-change']);
      expect(rows.map((row) => row.newTargetF)).toEqual([77, 76, null]);
      expect(rows.every((row) => row.dryRun && row.deviceTargetF === 78)).toBe(true);
      expect(autopilot.targetCalls()).toEqual([]);
    });

    test('a change by hand still holds it off', async () => {
      const autopilot = await setup({ config: { mode: 'dry-run' } });
      await autopilot.evaluateAt('2026-11-02T22:30');
      await autopilot.driver.setTargetTemperature('left', 80);
      await autopilot.evaluateAt('2026-11-02T22:50');
      expect(autopilot.decisions().at(-1)).toMatchObject({
        kind: 'suspended',
        reason: 'manual-override',
        dryRun: true,
      });
    });

    test('a value set by hand is not mistaken for a new change once the hold has passed', async () => {
      const autopilot = await setup({ config: { mode: 'dry-run' } });
      await autopilot.driver.setTargetTemperature('left', 80);
      await autopilot.evaluateAt('2026-11-02T22:30');
      await autopilot.evaluateAt('2026-11-02T22:40');
      expect(autopilot.decisions().map((row) => row.reason)).toEqual([
        'manual-override',
        'manual-override',
      ]);
      await autopilot.evaluateAt('2026-11-03T02:35');
      expect(autopilot.decisions().at(-1)?.reason).not.toBe('manual-override');
    });

    test('moving a live side to dry run puts the schedule back first', async () => {
      const autopilot = await setup();
      await autopilot.evaluateAt('2026-11-02T22:30');
      expect(autopilot.targetCalls()).toHaveLength(1);
      saveAutopilotConfig(autopilot.db, 'left', {
        ...DEFAULT_SIDE_AUTOPILOT_CONFIG,
        mode: 'dry-run',
        profile: 'standard',
        maxDeltaF: 3,
      });
      await autopilot.evaluateAt('2026-11-02T22:50');
      expect(autopilot.targetCalls().at(-1)).toEqual({
        method: 'setTargetTemperature',
        side: 'left',
        temperatureF: 78,
      });
      expect(autopilot.decisions().some((row) => row.reason === 'restore-baseline')).toBe(true);
    });

    test('a hand-set value that happens to equal the pretended target is still a hand-set value', async () => {
      const autopilot = await setup({ config: { mode: 'dry-run' } });
      await autopilot.evaluateAt('2026-11-02T22:30');
      await autopilot.driver.setTargetTemperature('left', 77);
      saveAutopilotConfig(autopilot.db, 'left', {
        ...DEFAULT_SIDE_AUTOPILOT_CONFIG,
        mode: 'active',
        profile: 'standard',
        maxDeltaF: 3,
      });
      autopilot.driver.calls.length = 0;
      await autopilot.evaluateAt('2026-11-02T22:50');
      expect(autopilot.decisions().at(-1)).toMatchObject({
        kind: 'suspended',
        reason: 'manual-override',
      });
      expect(autopilot.targetCalls()).toEqual([]);
    });

    test('going live after a dry run starts from the Pod, not from what was only pretended', async () => {
      const autopilot = await setup({ config: { mode: 'dry-run' } });
      await autopilot.evaluateAt('2026-11-02T22:30');
      await autopilot.evaluateAt('2026-11-02T22:50');
      saveAutopilotConfig(autopilot.db, 'left', {
        ...DEFAULT_SIDE_AUTOPILOT_CONFIG,
        mode: 'active',
        profile: 'standard',
        maxDeltaF: 3,
      });
      await autopilot.evaluateAt('2026-11-02T23:10');
      expect(autopilot.targetCalls()).toEqual([
        { method: 'setTargetTemperature', side: 'left', temperatureF: 77 },
      ]);
      expect(autopilot.decisions().at(-1)).toMatchObject({ applied: true, dryRun: false });
    });
  });
});
