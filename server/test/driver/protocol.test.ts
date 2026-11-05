import { readFileSync } from 'node:fs';
import path from 'node:path';
import { TEMPERATURE_F } from '@free-sleep/shared';
import { describe, expect, test } from 'vitest';
import {
  decodeHubSettings,
  encodeAlarm,
  encodeHubSettings,
  encodeRequest,
  FrameReader,
  levelFromTemperatureF,
  parseStatusResponse,
  temperatureFFromLevel,
} from '../../src/driver/franken/protocol.ts';

const fixture = (name: string) =>
  readFileSync(
    path.resolve(import.meta.dirname, `../fixtures/franken/synthetic/${name}.txt`),
    'utf8',
  ).trimEnd();

describe('requests and framing', () => {
  test('commands carry their argument on a second line; DEVICE_STATUS has none', () => {
    expect(encodeRequest('DEVICE_STATUS')).toBe('14');
    expect(encodeRequest('TEMP_LEVEL_LEFT', '-10')).toBe('11\n-10');
    expect(encodeRequest('PRIME', 'empty')).toBe('13\nempty');
    expect(encodeRequest('SET_SETTINGS', 'a1\n626c')).toBe('8\na1626c');
  });

  test('frames split on a blank line, across and within chunks', () => {
    const reader = new FrameReader();
    expect(reader.push('a = 1\nb')).toEqual([]);
    expect(reader.push(' = 2\n\nc = 3\n\nd')).toEqual(['a = 1\nb = 2', 'c = 3']);
    expect(reader.push(' = 4\n\n')).toEqual(['d = 4']);
  });
});

describe('temperature conversion', () => {
  // The old server's conversion (upstream e517213, server/src/8sleep/loadDeviceStatus.ts), as the oracle.
  const legacyTempInF = (level: number) =>
    level === 0
      ? 83
      : level < 0
        ? Math.round(82.5 - (-level / 100) * 27.5)
        : Math.round(82.5 + (level / 100) * 27.5);
  const legacyLevelFromF = (temperatureF: number) =>
    Math.round(((temperatureF - 82.5) / 27.5) * 100);
  const levels = Array.from({ length: 201 }, (_, index) => index - 100);
  const temperatures = Array.from(
    { length: TEMPERATURE_F.max - TEMPERATURE_F.min + 1 },
    (_, index) => TEMPERATURE_F.min + index,
  );

  test('matches the old server for every level and every °F', () => {
    expect(levels.map(temperatureFFromLevel)).toEqual(levels.map(legacyTempInF));
    expect(temperatures.map(levelFromTemperatureF)).toEqual(temperatures.map(legacyLevelFromF));
  });

  test('every integer °F round-trips exactly through a level', () => {
    for (const temperatureF of temperatures) {
      expect(temperatureFFromLevel(levelFromTemperatureF(temperatureF)), String(temperatureF)).toBe(
        temperatureF,
      );
    }
  });

  // One °F spans about 3.6 levels, so a level read back from °F can move by up to 2. (The plan
  // asked for "within 1 level"; that is not achievable with integer °F.)
  test('a level read back through °F moves by at most 2', () => {
    const drift = levels.map((level) =>
      Math.abs(levelFromTemperatureF(temperatureFFromLevel(level)) - level),
    );
    expect(Math.max(...drift)).toBe(2);
  });

  test('°F outside the hardware range is rejected, not clamped', () => {
    expect(() => levelFromTemperatureF(111)).toThrow(RangeError);
    expect(() => levelFromTemperatureF(54)).toThrow(RangeError);
  });
});

describe('CBOR payloads match the old server byte for byte', () => {
  // Hex produced by the legacy `cbor` package (server/legacy) for the same inputs.
  test('alarm', () => {
    expect(
      encodeAlarm({ intensity: 100, durationSeconds: 600, pattern: 'rise', startAt: 1762100000 }),
    ).toBe('a462706c186462647519025862706964726973656274741a69078320');
    expect(
      encodeAlarm({ intensity: 1, durationSeconds: 10, pattern: 'double', startAt: 1762099200 }),
    ).toBe('a462706c016264750a62706966646f75626c656274741a69078000');
  });

  test('hub settings', () => {
    expect(encodeHubSettings({ ledBrightness: 0 })).toBe('a1626c6200');
    expect(encodeHubSettings({ ledBrightness: 100 })).toBe('a1626c621864');
    expect(decodeHubSettings('"a461760162676c190190626772190190626c621832"')).toEqual({
      v: 1,
      gainLeft: 400,
      gainRight: 400,
      ledBrightness: 50,
    });
  });
});

describe('DEVICE_STATUS parsing (synthetic fixtures)', () => {
  test('powered on, with tap counters', () => {
    const status = parseStatusResponse(fixture('powered-on'));
    expect(status.left).toEqual({
      currentTemperatureLevel: 37,
      targetTemperatureLevel: 100,
      currentTemperatureF: 93,
      targetTemperatureF: 110,
      secondsRemaining: 43188,
      isOn: true,
      taps: { doubleTap: 3, tripleTap: 1, quadTap: 0 },
    });
    expect(status.right).toMatchObject({
      targetTemperatureF: 55,
      secondsRemaining: 600,
      isOn: true,
    });
    expect(status.right.taps).toEqual({ doubleTap: 0, tripleTap: 2, quadTap: 5 });
    expect(status.settings.ledBrightness).toBe(50);
    expect(status.sensorLabel).toBe('"20500-0001-I05-00000000"');
  });

  test('powered off', () => {
    const status = parseStatusResponse(fixture('powered-off'));
    expect([status.left.isOn, status.right.isOn]).toEqual([false, false]);
    expect(status.left.targetTemperatureF).toBe(83);
  });

  test('priming with low water', () => {
    expect(parseStatusResponse(fixture('priming-water-low'))).toMatchObject({
      isPriming: true,
      isWaterLevelOk: false,
    });
  });

  test('a cover without gestures has no tap counters', () => {
    const status = parseStatusResponse(fixture('no-gestures'));
    expect([status.left.taps, status.right.taps]).toEqual([undefined, undefined]);
  });

  test.each([
    ['a negative heat time', (text: string) => text.replace('heatTimeL = 43188', 'heatTimeL = -1')],
    [
      'an unknown water level',
      (text: string) => text.replace('waterLevel = true', 'waterLevel = low'),
    ],
    ['a missing field', (text: string) => text.replace(/^heatLevelR = .*$/m, '')],
    ['a malformed tap counter', (text: string) => text.replace('{"l":3,"r":0}', '{"l":3}')],
  ])('throws on %s instead of guessing', (_label, corrupt) => {
    expect(() => parseStatusResponse(corrupt(fixture('powered-on')))).toThrow();
  });
});
