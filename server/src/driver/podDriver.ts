// The hardware boundary. Everything above this sees integer °F and these types only; the Franken
// protocol details live in driver/franken/.
import {
  TEMPERATURE_F,
  type FRANKEN_COMMAND_NAMES,
  type Gesture,
  type Side,
} from '@free-sleep/shared';

export type TapCounts = Record<Gesture, number>;

export type SideHardwareStatus = {
  currentTemperatureLevel: number;
  targetTemperatureLevel: number;
  currentTemperatureF: number;
  targetTemperatureF: number;
  secondsRemaining: number;
  isOn: boolean;
  /** Running tap counters; undefined when the cover reports no gestures (Pod 3). */
  taps: TapCounts | undefined;
};

export type HubSettings = { v: number; gainLeft: number; gainRight: number; ledBrightness: number };

/** Only the given keys are sent. */
export type HubSettingsUpdate = {
  gainLeft?: number | undefined;
  gainRight?: number | undefined;
  ledBrightness?: number | undefined;
};

export type PodStatus = {
  left: SideHardwareStatus;
  right: SideHardwareStatus;
  isWaterLevelOk: boolean;
  isPriming: boolean;
  settings: HubSettings;
  /** Cover hardware label; the Pod model is derived from it (driver/adapters/podModel.ts). */
  sensorLabel: string;
};

export type AlarmVibration = {
  /** 1-100. */
  intensity: number;
  pattern: 'double' | 'rise';
  durationSeconds: number;
  /** Epoch seconds. */
  startAt: number;
};

export type ConnectionState =
  | { kind: 'connecting'; since: number }
  | { kind: 'connected'; since: number }
  | { kind: 'failed'; since: number; reason: string };

export const FRANKEN_COMMANDS = {
  HELLO: '0',
  SET_TEMP: '1',
  SET_ALARM: '2',
  ALARM_LEFT: '5',
  ALARM_RIGHT: '6',
  SET_SETTINGS: '8',
  LEFT_TEMP_DURATION: '9',
  RIGHT_TEMP_DURATION: '10',
  TEMP_LEVEL_LEFT: '11',
  TEMP_LEVEL_RIGHT: '12',
  PRIME: '13',
  DEVICE_STATUS: '14',
  ALARM_CLEAR: '16',
} as const;

export type FrankenCommand = keyof typeof FRANKEN_COMMANDS;

// The API's command list (shared) and this table must name the same commands, both ways.
type SameMembers<First, Second> = [First] extends [Second]
  ? [Second] extends [First]
    ? true
    : false
  : false;
export const COMMAND_LISTS_MATCH: SameMembers<
  FrankenCommand,
  (typeof FRANKEN_COMMAND_NAMES)[number]
> = true;

export type PodDriver = {
  getStatus(): Promise<PodStatus>;
  setPower(side: Side, on: boolean): Promise<void>;
  /** Integer °F within 55-110; anything else throws. */
  setTargetTemperature(side: Side, temperatureF: number): Promise<void>;
  /** Positive integer seconds. */
  setRemainingSeconds(side: Side, seconds: number): Promise<void>;
  prime(): Promise<void>;
  setAlarm(side: Side, alarm: AlarmVibration): Promise<void>;
  clearAlarm(): Promise<void>;
  setHubSettings(settings: HubSettingsUpdate): Promise<void>;
  /** Sends any command from the table; for device.rawCommand. Returns the raw response. */
  rawCommand(command: FrankenCommand, arg: string): Promise<string>;
  connectionState(): ConnectionState;
  /** Times the connection was lost and made again since the server started. */
  reconnectCount(): number;
  close(): Promise<void>;
};

/** Thrown for a request the hardware must never receive. Both drivers use these checks. */
export class DriverInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DriverInputError';
  }
}

export function assertTemperatureF(temperatureF: number): void {
  if (
    !Number.isInteger(temperatureF) ||
    temperatureF < TEMPERATURE_F.min ||
    temperatureF > TEMPERATURE_F.max
  ) {
    throw new DriverInputError(
      `Target temperature must be an integer from ${String(TEMPERATURE_F.min)} to ${String(TEMPERATURE_F.max)} °F, got ${String(temperatureF)}`,
    );
  }
}

export function assertPositiveSeconds(seconds: number): void {
  if (!Number.isInteger(seconds) || seconds <= 0) {
    throw new DriverInputError(`Seconds must be a positive integer, got ${String(seconds)}`);
  }
}

export function assertAlarmVibration(alarm: AlarmVibration): void {
  if (!Number.isInteger(alarm.intensity) || alarm.intensity < 1 || alarm.intensity > 100) {
    throw new DriverInputError(
      `Alarm intensity must be an integer from 1 to 100, got ${String(alarm.intensity)}`,
    );
  }
  assertPositiveSeconds(alarm.durationSeconds);
  if (!Number.isInteger(alarm.startAt))
    throw new DriverInputError('Alarm startAt must be epoch seconds');
}
