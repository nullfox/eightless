import { execFile } from 'node:child_process';

/** Signal of the active network from `nmcli -t -f ACTIVE,SSID,SIGNAL dev wifi`; 0 if none is active. */
export function parseWifiSignal(nmcliOutput: string): number {
  const active = nmcliOutput.split('\n').find((line) => line.startsWith('yes:'));
  if (!active) return 0;
  // SSIDs can contain ':' (escaped as '\:' by nmcli -t); the signal is the last field.
  const signal = Number(active.slice(active.lastIndexOf(':') + 1));
  return Number.isInteger(signal) ? signal : 0;
}

/** Reads the current signal; resolves 0 when nmcli is missing or fails (as the old server did). */
export function readWifiSignal(): Promise<number> {
  return new Promise((resolve) => {
    execFile(
      'nmcli',
      ['-t', '-f', 'ACTIVE,SSID,SIGNAL', 'dev', 'wifi'],
      { timeout: 2000 },
      (error, stdout) => {
        resolve(error ? 0 : parseWifiSignal(stdout));
      },
    );
  });
}
