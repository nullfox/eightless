import { execFile, spawn } from 'node:child_process';

/** Runs a program with fixed arguments (no shell). Rejects on a non-zero exit. */
export type CommandRunner = (file: string, args: readonly string[]) => Promise<void>;

export const runCommand: CommandRunner = (file, args) =>
  new Promise((resolve, reject) => {
    execFile(file, args, (error) => {
      if (error)
        reject(new Error(`${file} ${args.join(' ')} failed: ${error.message}`, { cause: error }));
      else resolve();
    });
  });

/** sudoers allows exactly this command for the dac user. */
export const rebootPod = (run: CommandRunner) => run('sudo', ['/sbin/reboot']);

/** sudoers allows exactly this command for the dac user; --no-block returns once queued. */
export const updatePod = (run: CommandRunner) =>
  run('sudo', ['/bin/systemctl', 'start', 'free-sleep-update.service', '--no-block']);

/**
 * Starts the biometrics installer (sudoers: /bin/sh <script>) and returns without waiting; it
 * runs for minutes and reports progress itself through POST /api/services.
 */
export function startBiometricsInstall(scriptPath: string): void {
  const child = spawn('sudo', ['/bin/sh', scriptPath], { detached: true, stdio: 'ignore' });
  child.unref();
}
