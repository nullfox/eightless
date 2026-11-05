import { describe, expect, test } from 'vitest';
import { defaultSettings } from '../../src/db/defaults.ts';
import { createDeviceService } from '../../src/device/deviceService.ts';
import { FakeDriver } from '../../src/driver/fake/fakeDriver.ts';

function setup(awayMode: { left: boolean; right: boolean }) {
  const driver = new FakeDriver(() => 1_000);
  const settings = defaultSettings('user');
  settings.left.awayMode = awayMode.left;
  settings.right.awayMode = awayMode.right;
  return { driver, service: createDeviceService({ driver, getSettings: () => settings }) };
}

describe('device service', () => {
  test('updates one side: power, then target, then remaining time', async () => {
    const { driver, service } = setup({ left: false, right: false });
    await service.updateSide('left', {
      isOn: true,
      targetTemperatureF: 75,
      secondsRemaining: 3600,
    });
    expect(driver.calls).toEqual([
      { method: 'setPower', side: 'left', on: true },
      { method: 'setTargetTemperature', side: 'left', temperatureF: 75 },
      { method: 'setRemainingSeconds', side: 'left', seconds: 3600 },
    ]);
  });

  test.each([
    { left: true, right: false },
    { left: false, right: true },
  ])('away mode ($left/$right) sends every command to both sides', async (awayMode) => {
    const { driver, service } = setup(awayMode);
    await service.updateSide('right', { isOn: false, targetTemperatureF: 70 });
    expect(driver.calls).toEqual([
      { method: 'setPower', side: 'left', on: false },
      { method: 'setPower', side: 'right', on: false },
      { method: 'setTargetTemperature', side: 'left', temperatureF: 70 },
      { method: 'setTargetTemperature', side: 'right', temperatureF: 70 },
    ]);
  });
});
