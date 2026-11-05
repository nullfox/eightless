// Policy above the driver. Away mode: while either side is away, a command for one side goes to
// both, as the old server did, so the empty side mirrors the occupied one.
import type { Settings, Side } from '@free-sleep/shared';
import type { PodDriver } from '../driver/podDriver.ts';

export type SideUpdate = {
  isOn?: boolean | undefined;
  targetTemperatureF?: number | undefined;
  secondsRemaining?: number | undefined;
};

export type DeviceService = ReturnType<typeof createDeviceService>;

export function createDeviceService(deps: { driver: PodDriver; getSettings: () => Settings }) {
  /** Applies power, then target, then remaining time; each to both sides when away mode is on. */
  async function updateSide(side: Side, update: SideUpdate): Promise<void> {
    const settings = deps.getSettings();
    const bothSides = settings.left.awayMode || settings.right.awayMode;
    const sides: Side[] = bothSides ? ['left', 'right'] : [side];

    if (update.isOn !== undefined) {
      for (const target of sides) await deps.driver.setPower(target, update.isOn);
    }
    if (update.targetTemperatureF !== undefined) {
      for (const target of sides)
        await deps.driver.setTargetTemperature(target, update.targetTemperatureF);
    }
    if (update.secondsRemaining !== undefined) {
      for (const target of sides)
        await deps.driver.setRemainingSeconds(target, update.secondsRemaining);
    }
  }

  return { updateSide };
}
