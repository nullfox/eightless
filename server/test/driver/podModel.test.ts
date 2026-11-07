import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import {
  coverModelFromSensorLabel,
  hubModelFromDeviceLabel,
  resolveDacSocketPath,
} from '../../src/driver/adapters/podModel.ts';

describe('cover model from sensorLabel', () => {
  test.each([
    ['"20500-0001-I05-00000000"', 'Pod 4'],
    ['20400-0001-H03-00000000', 'Pod 3'], // unverified on hardware
    ['20600-0001-J01-00000000', 'Pod 5'], // unverified on hardware
    ['20300-0001-A01-00000000', 'Version not found'],
    ['no-revision', 'Version not found'],
  ])('%s is %s', (label, model) => {
    expect(coverModelFromSensorLabel(label)).toBe(model);
  });
});

describe('hub model from device-label', () => {
  test.each([
    ['xx-xx-G10-xx', false, 'Pod 4'],
    ['xx-xx-G53-xx', false, 'Pod 5'], // unverified on hardware
    ['xx-xx-F02-xx', true, 'Pod 3'], // unverified on hardware
    ['xx-xx-F02-xx', false, 'Version not found'],
    [undefined, false, 'Version not found'],
  ] as const)('%s (Pod 3 layout: %s) is %s', (label, isPod3Layout, model) => {
    expect(hubModelFromDeviceLabel(label, isPod3Layout)).toBe(model);
  });
});

describe('dac.sock path', () => {
  test('uses dac_sock_path.txt from the data folder, without its newline or a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const dataFolder = mkdtempSync(path.join(tmpdir(), 'eightless-data-'));
    writeFileSync(path.join(dataFolder, 'dac_sock_path.txt'), '/persistent/deviceinfo/dac.sock\n');
    expect(resolveDacSocketPath(dataFolder)).toBe('/persistent/deviceinfo/dac.sock');
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  test('falls back to the Pod 3 path as the old server did, and warns which file is missing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const dataFolder = mkdtempSync(path.join(tmpdir(), 'eightless-data-'));
    expect(resolveDacSocketPath(dataFolder)).toBe('/deviceinfo/dac.sock');
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]?.[0]).toContain(path.join(dataFolder, 'dac_sock_path.txt'));
    expect(warn.mock.calls[0]?.[0]).toContain('/deviceinfo/dac.sock');
    warn.mockRestore();
  });
});
