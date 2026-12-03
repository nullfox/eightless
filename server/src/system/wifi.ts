import { execFile } from 'node:child_process';

/** Signal of the active network from `nmcli -t -f ACTIVE,SSID,SIGNAL dev wifi`; 0 if none is active. */
export function parseWifiSignal(nmcliOutput: string): number {
  const active = nmcliOutput.split('\n').find((line) => line.startsWith('yes:'));
  if (!active) return 0;
  // SSIDs can contain ':' (escaped as '\:' by nmcli -t); the signal is the last field.
  const signal = Number(active.slice(active.lastIndexOf(':') + 1));
  return Number.isInteger(signal) ? signal : 0;
}

/**
 * Reads the current signal; resolves 0 when nmcli is missing or fails (as the old server did).
 * `--rescan no` reads NetworkManager's cached scan list. Without it, nmcli starts a scan when the
 * list is over 30 seconds old: on a Pod 4 that took up to 4 s in 3 of 60 reads, past the timeout,
 * so health flickered to "no Wi-Fi". The cached signal is as fresh as NetworkManager's own scans.
 */
export function readWifiSignal(): Promise<number> {
  return new Promise((resolve) => {
    execFile(
      'nmcli',
      ['-t', '-f', 'ACTIVE,SSID,SIGNAL', 'dev', 'wifi', 'list', '--rescan', 'no'],
      { timeout: 2000 },
      (error, stdout) => {
        resolve(error ? 0 : parseWifiSignal(stdout));
      },
    );
  });
}
