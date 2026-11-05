// The Franken wire protocol (dac.sock), as the old server spoke it. Pure functions only.
import { decode, encode } from 'cbor2';
import { z } from 'zod';
import { TEMPERATURE_LEVEL } from '@free-sleep/shared';
import {
  FRANKEN_COMMANDS,
  type AlarmVibration,
  type FrankenCommand,
  type HubSettings,
  type PodStatus,
  type SideHardwareStatus,
  type TapCounts,
} from '../podDriver.ts';

/** Separates requests and responses on the socket. */
export const FRAME_SEPARATOR = '\n\n';

/**
 * The old server turned a side on with this duration. It may cap schedules longer than 12 hours;
 * P0-6 checks on hardware and P4-6 handles the outcome.
 */
export const ON_DURATION_SECONDS = 43_200;

/** `<number>\n<arg>` for commands, `<number>` alone for DEVICE_STATUS. Newlines in args are removed. */
export function encodeRequest(command: FrankenCommand, arg?: string): string {
  const number = FRANKEN_COMMANDS[command];
  return arg === undefined ? number : `${number}\n${arg.replace(/\n/g, '')}`;
}

/** Splits a byte stream into frames. Partial frames wait for more data. */
export class FrameReader {
  private buffered = '';

  push(chunk: string): string[] {
    this.buffered += chunk;
    const parts = this.buffered.split(FRAME_SEPARATOR);
    this.buffered = parts.pop() ?? '';
    return parts;
  }
}

// ----- Temperature: level -100..100 maps linearly onto 55..110 °F, level 0 = 82.5 °F. ------------
// One °F is about 3.6 levels, so °F -> level -> °F is exact but level -> °F -> level is not.

export function temperatureFFromLevel(level: number): number {
  return Math.round(82.5 + (level / 100) * 27.5);
}

export function levelFromTemperatureF(temperatureF: number): number {
  const level = Math.round(((temperatureF - 82.5) / 27.5) * 100);
  if (level < TEMPERATURE_LEVEL.min || level > TEMPERATURE_LEVEL.max) {
    throw new RangeError(`${String(temperatureF)} °F is outside the hardware range`);
  }
  return level;
}

// ----- CBOR payloads -----------------------------------------------------------------------------

const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex');

/** ALARM_LEFT / ALARM_RIGHT argument. Byte-identical to the old server's `cbor` encoding. */
export function encodeAlarm(alarm: AlarmVibration): string {
  return toHex(
    encode({
      pl: alarm.intensity,
      du: alarm.durationSeconds,
      pi: alarm.pattern,
      tt: alarm.startAt,
    }),
  );
}

const SETTINGS_KEYS = [
  ['gainLeft', 'gl'],
  ['gainRight', 'gr'],
  ['ledBrightness', 'lb'],
] as const;

/** SET_SETTINGS argument: only the given keys, in a fixed order. */
export function encodeHubSettings(
  settings: Partial<Pick<HubSettings, 'gainLeft' | 'gainRight' | 'ledBrightness'>>,
): string {
  const payload: Record<string, number> = {};
  for (const [name, key] of SETTINGS_KEYS) {
    const value = settings[name];
    if (value !== undefined) payload[key] = value;
  }
  return toHex(encode(payload));
}

const RawSettingsSchema = z.object({
  v: z.number(),
  gl: z.number(),
  gr: z.number(),
  lb: z.number(),
});

export function decodeHubSettings(hex: string): HubSettings {
  const raw = RawSettingsSchema.parse(decode(Buffer.from(hex.replace(/"/g, ''), 'hex')));
  return { v: raw.v, gainLeft: raw.gl, gainRight: raw.gr, ledBrightness: raw.lb };
}

// ----- DEVICE_STATUS response --------------------------------------------------------------------

const integerString = z.string().regex(/^-?\d+$/);
const RawStatusSchema = z.object({
  tgHeatLevelR: integerString,
  tgHeatLevelL: integerString,
  heatTimeL: z.string().regex(/^\d+$/),
  heatLevelL: integerString,
  heatTimeR: z.string().regex(/^\d+$/),
  heatLevelR: integerString,
  sensorLabel: z.string(),
  waterLevel: z.enum(['true', 'false']),
  priming: z.enum(['true', 'false']),
  settings: z.string(),
  doubleTap: z.string().optional(),
  tripleTap: z.string().optional(),
  quadTap: z.string().optional(),
});

const TapFieldSchema = z.object({ l: z.number().int(), r: z.number().int() });

/** Parses `key = value` lines. Throws on anything the schema does not recognize. */
export function parseStatusResponse(response: string): PodStatus {
  const fields = Object.fromEntries(
    response
      .split('\n')
      .filter((line) => line.includes(' = '))
      .map((line) => {
        const at = line.indexOf(' = ');
        return [line.slice(0, at), line.slice(at + 3)];
      }),
  );
  const raw = RawStatusSchema.parse(fields);

  const taps = (side: 'l' | 'r'): TapCounts | undefined => {
    if (raw.doubleTap === undefined || raw.tripleTap === undefined || raw.quadTap === undefined)
      return undefined;
    const count = (field: string) => TapFieldSchema.parse(JSON.parse(field))[side];
    return {
      doubleTap: count(raw.doubleTap),
      tripleTap: count(raw.tripleTap),
      quadTap: count(raw.quadTap),
    };
  };

  const side = (
    current: string,
    target: string,
    time: string,
    tapSide: 'l' | 'r',
  ): SideHardwareStatus => {
    const secondsRemaining = Number(time);
    return {
      currentTemperatureLevel: Number(current),
      targetTemperatureLevel: Number(target),
      currentTemperatureF: temperatureFFromLevel(Number(current)),
      targetTemperatureF: temperatureFFromLevel(Number(target)),
      secondsRemaining,
      isOn: secondsRemaining > 0,
      taps: taps(tapSide),
    };
  };

  return {
    left: side(raw.heatLevelL, raw.tgHeatLevelL, raw.heatTimeL, 'l'),
    right: side(raw.heatLevelR, raw.tgHeatLevelR, raw.heatTimeR, 'r'),
    isWaterLevelOk: raw.waterLevel === 'true',
    isPriming: raw.priming === 'true',
    settings: decodeHubSettings(raw.settings),
    sensorLabel: raw.sensorLabel,
  };
}
