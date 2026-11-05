// The DeviceStatus the API and GET /api/deviceStatus return: hardware status plus what the server
// knows (models, release, wifi, alarm). Same shape as the old server's response.
import type { DeviceStatus, Side } from '@free-sleep/shared';
import { coverModelFromSensorLabel, type PodModel } from '../driver/adapters/podModel.ts';
import type { PodStatus } from '../driver/podDriver.ts';
import type { ServerInfo } from '../system/version.ts';

export function composeDeviceStatus(
  status: PodStatus,
  context: {
    hubModel: PodModel;
    serverInfo: ServerInfo;
    /** 0 when unknown, as the old server reported it. */
    wifiStrength: number;
    isAlarmVibrating: (side: Side) => boolean;
  },
): DeviceStatus {
  const side = (name: Side) => {
    const hardware = status[name];
    return {
      currentTemperatureLevel: hardware.currentTemperatureLevel,
      currentTemperatureF: hardware.currentTemperatureF,
      targetTemperatureF: hardware.targetTemperatureF,
      secondsRemaining: hardware.secondsRemaining,
      isOn: hardware.isOn,
      isAlarmVibrating: context.isAlarmVibrating(name),
      ...(hardware.taps ? { taps: hardware.taps } : {}),
    };
  };
  return {
    left: side('left'),
    right: side('right'),
    waterLevel: status.isWaterLevelOk ? 'true' : 'false',
    isPriming: status.isPriming,
    settings: status.settings,
    coverVersion: coverModelFromSensorLabel(status.sensorLabel),
    hubVersion: context.hubModel,
    freeSleep: { version: context.serverInfo.version, branch: context.serverInfo.branch },
    wifiStrength: context.wifiStrength,
  };
}
