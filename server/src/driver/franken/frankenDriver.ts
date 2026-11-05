import type { Side } from '@free-sleep/shared';
import {
  assertAlarmVibration,
  assertPositiveSeconds,
  assertTemperatureF,
  type FrankenCommand,
  type PodDriver,
} from '../podDriver.ts';
import type { FrankenConnection } from './connection.ts';
import {
  encodeAlarm,
  encodeHubSettings,
  encodeRequest,
  levelFromTemperatureF,
  ON_DURATION_SECONDS,
  parseStatusResponse,
} from './protocol.ts';

// Commands the old server sent with no meaningful argument carried the literal 'empty'.
const NO_ARGUMENT = 'empty';

/** PodDriver over the real dac.sock. Responses to set commands are not interpreted (as before). */
export function createFrankenDriver(connection: FrankenConnection): PodDriver {
  const send = async (command: FrankenCommand, arg: string) => {
    await connection.request(encodeRequest(command, arg));
  };
  const duration = (side: Side): FrankenCommand =>
    side === 'left' ? 'LEFT_TEMP_DURATION' : 'RIGHT_TEMP_DURATION';

  return {
    getStatus: async () =>
      parseStatusResponse(await connection.request(encodeRequest('DEVICE_STATUS'))),
    setPower: (side, on) => send(duration(side), on ? String(ON_DURATION_SECONDS) : '0'),
    setTargetTemperature: async (side, temperatureF) => {
      assertTemperatureF(temperatureF);
      await send(
        side === 'left' ? 'TEMP_LEVEL_LEFT' : 'TEMP_LEVEL_RIGHT',
        String(levelFromTemperatureF(temperatureF)),
      );
    },
    setRemainingSeconds: async (side, seconds) => {
      assertPositiveSeconds(seconds);
      await send(duration(side), String(seconds));
    },
    prime: () => send('PRIME', NO_ARGUMENT),
    setAlarm: async (side, alarm) => {
      assertAlarmVibration(alarm);
      await send(side === 'left' ? 'ALARM_LEFT' : 'ALARM_RIGHT', encodeAlarm(alarm));
    },
    clearAlarm: () => send('ALARM_CLEAR', NO_ARGUMENT),
    setHubSettings: (settings) => send('SET_SETTINGS', encodeHubSettings(settings)),
    rawCommand: (command, arg) => connection.request(encodeRequest(command, arg)),
    connectionState: () => connection.connectionState(),
    reconnectCount: () => connection.reconnectCount(),
    close: () => connection.close(),
  };
}
