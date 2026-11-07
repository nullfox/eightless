// Pod 3/4/5 differences, normalized here so nothing else branches on the model.
// Verified on hardware: none yet. Pod 4 is the only model available (HANDOFF.md owner decision 3);
// the Pod 3 and Pod 5 rules are ported from the old server and are unverified.
import { access, readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export type PodModel = 'Pod 3' | 'Pod 4' | 'Pod 5' | 'Version not found';

/** Third `-` segment of a hardware label, e.g. `I05` in `xxxx-xxxx-I05-xxxx`. */
const hardwareRevision = (label: string) => label.split('-')[2];

/** Cover model from DEVICE_STATUS sensorLabel. Revisions compare as strings, as before. */
export function coverModelFromSensorLabel(sensorLabel: string): PodModel {
  const revision = hardwareRevision(sensorLabel);
  if (revision === undefined) return 'Version not found';
  if (revision >= 'J00') return 'Pod 5'; // unverified: from a community report
  if (revision >= 'I00') return 'Pod 4';
  if (revision >= 'H00') return 'Pod 3'; // unverified
  return 'Version not found';
}

/** Hub model from the device-label file. `isPod3Layout`: the label lives at /deviceinfo/. */
export function hubModelFromDeviceLabel(
  label: string | undefined,
  isPod3Layout: boolean,
): PodModel {
  if (label === undefined) return 'Version not found';
  const revision = hardwareRevision(label);
  if (revision !== undefined && revision >= 'G53') return 'Pod 5'; // unverified
  if (revision !== undefined && revision >= 'G00') return 'Pod 4';
  return isPod3Layout ? 'Pod 3' : 'Version not found'; // Pod 3 unverified
}

/**
 * The old monitor polled every 2 s on covers with gestures and every 60 s on Pod 3. Before the
 * first status (model unknown) it retries every 2 s.
 */
export function statusPollIntervalMs(coverModel: PodModel | undefined): number {
  return coverModel === 'Pod 3' ? 60_000 : 2_000;
}

const POD3_DEVICE_LABEL = '/deviceinfo/device-label';
const POD4_DEVICE_LABEL = '/persistent/deviceinfo/device-label';

async function exists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

export async function detectHubModel(): Promise<PodModel> {
  const isPod3Layout = await exists(POD3_DEVICE_LABEL);
  for (const file of [POD3_DEVICE_LABEL, POD4_DEVICE_LABEL]) {
    if (await exists(file))
      return hubModelFromDeviceLabel(await readFile(file, 'utf8'), isPod3Layout);
  }
  return hubModelFromDeviceLabel(undefined, isPod3Layout);
}

/**
 * dac.sock location: `<data folder>/dac_sock_path.txt` if the installer wrote one, else the Pod 3
 * path, as the old server did. (Pod 4/5 installs write the file.) The fallback is wrong on a Pod 4
 * or 5 and only shows up later as Franken never connecting, so it warns.
 */
export function resolveDacSocketPath(dataFolder: string): string {
  const configured = path.join(dataFolder, 'dac_sock_path.txt');
  if (existsSync(configured)) return readFileSync(configured, 'utf8').replace(/\r?\n/g, '');
  const pod3Path = '/deviceinfo/dac.sock';
  console.warn(
    `${configured} is missing, so using the Pod 3 path ${pod3Path}. ` +
      "If Franken can't connect, write frank's DAC_SOCKET path to that file.",
  );
  return pod3Path;
}
