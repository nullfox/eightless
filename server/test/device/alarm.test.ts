import { describe, expect, test } from 'vitest';
import { defaultSettings } from '../../src/db/defaults.ts';
import { createAlarmExecutor } from '../../src/device/alarm.ts';
import { FakeDriver } from '../../src/driver/fake/fakeDriver.ts';

function setup(options: { leftOn: boolean; leftAway?: boolean }) {
  const clock = { now: 1_800_000_000 };
  const driver = new FakeDriver(() => clock.now);
  const settings = defaultSettings('user');
  settings.left.awayMode = options.leftAway ?? false;
  const alarms = createAlarmExecutor({ driver, getSettings: () => settings, now: () => clock.now });
  return {
    clock,
    driver,
    alarms,
    powerOn: () => (options.leftOn ? driver.setPower('left', true) : Promise.resolve()),
  };
}
const request = {
  side: 'left' as const,
  vibrationIntensity: 50,
  vibrationPattern: 'rise' as const,
  durationSeconds: 3,
  force: false,
};

describe('alarm executor', () => {
  test('vibrates for at least 10 seconds, starting now', async () => {
    const { clock, driver, alarms, powerOn } = setup({ leftOn: true });
    await powerOn();
    expect(await alarms.trigger(request)).toEqual({
      kind: 'started',
      vibratingUntil: clock.now + 10,
    });
    expect(driver.calls.at(-1)).toEqual({
      method: 'setAlarm',
      side: 'left',
      alarm: { intensity: 50, pattern: 'rise', durationSeconds: 10, startAt: clock.now },
    });
    expect(alarms.isVibrating('left')).toBe(true);
    clock.now += 10;
    expect(alarms.isVibrating('left')).toBe(false);
  });

  test.each([
    [{ leftOn: false }, 'side-off'],
    [{ leftOn: true, leftAway: true }, 'away-mode'],
  ] as const)('%o is skipped (%s) unless forced', async (options, reason) => {
    const { alarms, powerOn } = setup(options);
    await powerOn();
    expect(await alarms.trigger(request)).toEqual({ kind: 'skipped', reason });
    expect((await alarms.trigger({ ...request, force: true })).kind).toBe('started');
  });

  test('clearing stops vibration on the hardware and in state', async () => {
    const { driver, alarms, powerOn } = setup({ leftOn: true });
    await powerOn();
    await alarms.trigger(request);
    await alarms.clear('left');
    expect(alarms.isVibrating('left')).toBe(false);
    expect(driver.calls.at(-1)).toEqual({ method: 'clearAlarm' });
  });
});
