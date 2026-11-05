// In-memory PodDriver for development, unit tests and Playwright. Time comes from `now`
// (epoch seconds), so tests control how a side's remaining time runs down.
import type { Gesture, Side } from '@free-sleep/shared';
import { levelFromTemperatureF, ON_DURATION_SECONDS } from '../franken/protocol.ts';
import {
  assertAlarmVibration,
  assertPositiveSeconds,
  assertTemperatureF,
  type AlarmVibration,
  type ConnectionState,
  type FrankenCommand,
  type HubSettingsUpdate,
  type PodDriver,
  type PodStatus,
  type SideHardwareStatus,
  type TapCounts,
} from '../podDriver.ts';

export type DriverCall =
  | { method: 'setPower'; side: Side; on: boolean }
  | { method: 'setTargetTemperature'; side: Side; temperatureF: number }
  | { method: 'setRemainingSeconds'; side: Side; seconds: number }
  | { method: 'prime' }
  | { method: 'setAlarm'; side: Side; alarm: AlarmVibration }
  | { method: 'clearAlarm' }
  | { method: 'setHubSettings'; settings: HubSettingsUpdate }
  | { method: 'rawCommand'; command: FrankenCommand; arg: string };

type SideState = {
  targetTemperatureF: number;
  currentTemperatureF: number;
  offAt: number | undefined;
  taps: TapCounts;
};

/** A Pod 4 cover label, so the monitor polls as it would on the owner's hardware. */
const POD4_SENSOR_LABEL = '"20500-0001-I05-00000000"';

export class FakeDriver implements PodDriver {
  /** Every command, in order, including ones scripted to fail. */
  readonly calls: DriverCall[] = [];
  private readonly now: () => number;
  private readonly sides: Record<Side, SideState>;
  private readonly failures: Error[] = [];
  private isPriming = false;
  private isWaterLevelOk = true;
  private ledBrightness = 50;

  constructor(now: () => number) {
    this.now = now;
    const side = (): SideState => ({
      targetTemperatureF: 83,
      currentTemperatureF: 80,
      offAt: undefined,
      taps: { doubleTap: 0, tripleTap: 0, quadTap: 0 },
    });
    this.sides = { left: side(), right: side() };
  }

  // ----- scripting -----

  /** The next `times` calls (status reads included) throw `error`. */
  failNext(error: Error, times = 1): void {
    for (let index = 0; index < times; index++) this.failures.push(error);
  }

  tap(side: Side, gesture: Gesture): void {
    this.sides[side].taps[gesture]++;
  }

  setCurrentTemperature(side: Side, temperatureF: number): void {
    this.sides[side].currentTemperatureF = temperatureF;
  }

  setWaterLevelOk(isOk: boolean): void {
    this.isWaterLevelOk = isOk;
  }

  finishPriming(): void {
    this.isPriming = false;
  }

  // ----- PodDriver -----

  async getStatus(): Promise<PodStatus> {
    this.throwIfScriptedToFail();
    const side = (name: Side): SideHardwareStatus => {
      const state = this.sides[name];
      const secondsRemaining =
        state.offAt === undefined ? 0 : Math.max(0, state.offAt - this.now());
      return {
        currentTemperatureLevel: levelFromTemperatureF(state.currentTemperatureF),
        targetTemperatureLevel: levelFromTemperatureF(state.targetTemperatureF),
        currentTemperatureF: state.currentTemperatureF,
        targetTemperatureF: state.targetTemperatureF,
        secondsRemaining,
        isOn: secondsRemaining > 0,
        taps: { ...state.taps },
      };
    };
    return Promise.resolve({
      left: side('left'),
      right: side('right'),
      isWaterLevelOk: this.isWaterLevelOk,
      isPriming: this.isPriming,
      settings: { v: 1, gainLeft: 400, gainRight: 400, ledBrightness: this.ledBrightness },
      sensorLabel: POD4_SENSOR_LABEL,
    });
  }

  async setPower(side: Side, on: boolean): Promise<void> {
    this.record({ method: 'setPower', side, on });
    this.sides[side].offAt = on ? this.now() + ON_DURATION_SECONDS : undefined;
    return Promise.resolve();
  }

  async setTargetTemperature(side: Side, temperatureF: number): Promise<void> {
    assertTemperatureF(temperatureF);
    this.record({ method: 'setTargetTemperature', side, temperatureF });
    this.sides[side].targetTemperatureF = temperatureF;
    return Promise.resolve();
  }

  async setRemainingSeconds(side: Side, seconds: number): Promise<void> {
    assertPositiveSeconds(seconds);
    this.record({ method: 'setRemainingSeconds', side, seconds });
    this.sides[side].offAt = this.now() + seconds;
    return Promise.resolve();
  }

  async prime(): Promise<void> {
    this.record({ method: 'prime' });
    this.isPriming = true;
    return Promise.resolve();
  }

  async setAlarm(side: Side, alarm: AlarmVibration): Promise<void> {
    assertAlarmVibration(alarm);
    this.record({ method: 'setAlarm', side, alarm });
    return Promise.resolve();
  }

  async clearAlarm(): Promise<void> {
    this.record({ method: 'clearAlarm' });
    return Promise.resolve();
  }

  async setHubSettings(settings: HubSettingsUpdate): Promise<void> {
    this.record({ method: 'setHubSettings', settings });
    if (settings.ledBrightness !== undefined) this.ledBrightness = settings.ledBrightness;
    return Promise.resolve();
  }

  async rawCommand(command: FrankenCommand, arg: string): Promise<string> {
    this.record({ method: 'rawCommand', command, arg });
    return Promise.resolve('');
  }

  connectionState(): ConnectionState {
    return { kind: 'connected', since: 0 };
  }

  reconnectCount(): number {
    return 0;
  }

  async close(): Promise<void> {
    return Promise.resolve();
  }

  private record(call: DriverCall): void {
    this.calls.push(call);
    this.throwIfScriptedToFail();
  }

  private throwIfScriptedToFail(): void {
    const failure = this.failures.shift();
    if (failure) throw failure;
  }
}
