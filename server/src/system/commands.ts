import { execFile } from 'node:child_process';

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
