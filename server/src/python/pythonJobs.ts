// Runs the biometrics scripts. No shell, a timeout, and one run per script at a time (the Pod is
// short on memory). The scripts and their arguments are the ones the old server used.
import { execFile } from 'node:child_process';
import { access, constants } from 'node:fs/promises';
import path from 'node:path';
import type { Side } from '@free-sleep/shared';

export type PythonExecution = {
  exitCode: number | null;
  signal: string | null;
  stderr: string;
  timedOut: boolean;
};

/** Runs `file args` and resolves with how it ended; never rejects for a failing script. */
export type PythonExecutor = (
  file: string,
  args: readonly string[],
  timeoutMs: number,
) => Promise<PythonExecution>;

export const execPython: PythonExecutor = (file, args, timeoutMs) =>
  new Promise((resolve) => {
    execFile(
      file,
      args,
      { timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024 },
      (error, _stdout, stderr) => {
        if (!error) {
          resolve({ exitCode: 0, signal: null, stderr, timedOut: false });
          return;
        }
        const exitCode = typeof error.code === 'number' ? error.code : null;
        resolve({
          exitCode,
          signal: error.signal ?? null,
          stderr,
          timedOut: error.killed === true && error.signal === 'SIGTERM',
        });
      },
    );
  });

export type PythonOutcome = { kind: 'succeeded' } | { kind: 'skipped'; reason: string };

export class PythonJobError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PythonJobError';
  }
}

const STDERR_TAIL_BYTES = 4096;

export type PythonJobs = ReturnType<typeof createPythonJobs>;

export function createPythonJobs(deps: {
  /** /home/dac/venv/bin/python on the Pod. */
  pythonPath: string;
  /** The repo's biometrics/ folder. */
  biometricsDir: string;
  executor: PythonExecutor;
  timeoutMs: number;
}) {
  const inFlight = new Set<string>();

  async function run(script: string, args: string[]): Promise<PythonOutcome> {
    try {
      await access(deps.pythonPath, constants.X_OK);
    } catch {
      return {
        kind: 'skipped',
        reason: `${deps.pythonPath} not present (biometrics not installed)`,
      };
    }
    if (inFlight.has(script)) return { kind: 'skipped', reason: `${script} is already running` };
    inFlight.add(script);
    try {
      const result = await deps.executor(
        deps.pythonPath,
        ['-B', path.join(deps.biometricsDir, script), ...args],
        deps.timeoutMs,
      );
      if (result.exitCode === 0) return { kind: 'succeeded' };
      const how = result.timedOut
        ? `timed out after ${String(deps.timeoutMs)} ms`
        : `exited with ${result.exitCode === null ? `signal ${String(result.signal)}` : `code ${String(result.exitCode)}`}`;
      throw new PythonJobError(`${script} ${how}: ${result.stderr.slice(-STDERR_TAIL_BYTES)}`);
    } finally {
      inFlight.delete(script);
    }
  }

  const window = (side: Side, start: Date, end: Date) => [
    `--side=${side}`,
    `--start_time=${start.toISOString()}`,
    `--end_time=${end.toISOString()}`,
  ];

  return {
    analyzeSleep: (side: Side, start: Date, end: Date) =>
      run('sleep_detection/analyze_sleep.py', window(side, start, end)),
    calibrate: (side: Side, start: Date, end: Date) =>
      run('sleep_detection/calibrate_sensor_thresholds.py', window(side, start, end)),
  };
}
