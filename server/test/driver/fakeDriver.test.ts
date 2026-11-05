import { describe, expect, test } from 'vitest';
import { FakeDriver } from '../../src/driver/fake/fakeDriver.ts';

function driverWithClock(start = 1_000_000) {
  const clock = { now: start };
  return { clock, driver: new FakeDriver(() => clock.now) };
}

describe('FakeDriver', () => {
  test('power on runs down with the clock and turns off at zero', async () => {
    const { clock, driver } = driverWithClock();
    await driver.setPower('left', true);
    expect((await driver.getStatus()).left).toMatchObject({ isOn: true, secondsRemaining: 43_200 });
    clock.now += 43_199;
    expect((await driver.getStatus()).left).toMatchObject({ isOn: true, secondsRemaining: 1 });
    clock.now += 1;
    expect((await driver.getStatus()).left).toMatchObject({ isOn: false, secondsRemaining: 0 });
  });

  test('applies the same input checks as the Franken driver', async () => {
    const { driver } = driverWithClock();
    await expect(driver.setTargetTemperature('left', 111)).rejects.toThrow(
      /integer from 55 to 110/,
    );
    await expect(driver.setRemainingSeconds('left', 0)).rejects.toThrow(/positive integer/);
    expect(driver.calls).toEqual([]);
  });

  test('scripted failures throw for the given number of calls, and the calls are still logged', async () => {
    const { driver } = driverWithClock();
    driver.failNext(new Error('socket gone'), 2);
    await expect(driver.setPower('right', true)).rejects.toThrow('socket gone');
    await expect(driver.getStatus()).rejects.toThrow('socket gone');
    await driver.setPower('right', true);
    expect(driver.calls).toEqual([
      { method: 'setPower', side: 'right', on: true },
      { method: 'setPower', side: 'right', on: true },
    ]);
  });

  test('scripted taps show up as counters', async () => {
    const { driver } = driverWithClock();
    driver.tap('right', 'tripleTap');
    driver.tap('right', 'tripleTap');
    expect((await driver.getStatus()).right.taps).toEqual({
      doubleTap: 0,
      tripleTap: 2,
      quadTap: 0,
    });
  });
});
