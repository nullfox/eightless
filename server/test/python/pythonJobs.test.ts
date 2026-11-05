import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import {
  createPythonJobs,
  PythonJobError,
  type PythonExecution,
} from '../../src/python/pythonJobs.ts';

function fakePython() {
  const dir = mkdtempSync(path.join(tmpdir(), 'eightless-venv-'));
  const pythonPath = path.join(dir, 'python');
  writeFileSync(pythonPath, '#!/bin/sh\n');
  chmodSync(pythonPath, 0o755);
  return pythonPath;
}

function setup(respond: () => Promise<PythonExecution>, pythonPath = fakePython()) {
  const calls: { file: string; args: readonly string[]; timeoutMs: number }[] = [];
  const jobs = createPythonJobs({
    pythonPath,
    biometricsDir: '/home/dac/free-sleep/biometrics',
    timeoutMs: 600_000,
    executor: (file, args, timeoutMs) => {
      calls.push({ file, args, timeoutMs });
      return respond();
    },
  });
  return { jobs, calls, pythonPath };
}

const ok = (): Promise<PythonExecution> =>
  Promise.resolve({ exitCode: 0, signal: null, stderr: '', timedOut: false });
const start = new Date('2026-11-03T03:30:00.000Z');
const end = new Date('2026-11-03T16:30:00.000Z');

describe('python jobs', () => {
  test('runs the script with -B and the old arguments, as separate argv entries', async () => {
    const { jobs, calls, pythonPath } = setup(ok);
    expect(await jobs.analyzeSleep('left', start, end)).toEqual({ kind: 'succeeded' });
    expect(calls).toEqual([
      {
        file: pythonPath,
        args: [
          '-B',
          '/home/dac/free-sleep/biometrics/sleep_detection/analyze_sleep.py',
          '--side=left',
          '--start_time=2026-11-03T03:30:00.000Z',
          '--end_time=2026-11-03T16:30:00.000Z',
        ],
        timeoutMs: 600_000,
      },
    ]);
  });

  test('shell metacharacters are never interpreted', async () => {
    const { jobs, calls } = setup(ok);
    // Side is typed, but the dates are formatted strings; check nothing is joined into one command.
    await jobs.calibrate('right', start, end);
    expect(calls[0]?.args).toHaveLength(5);
    expect(calls[0]?.args.every((arg) => !arg.includes(' '))).toBe(true);
  });

  test('a non-zero exit throws with the exit code and the end of stderr', async () => {
    const { jobs } = setup(() =>
      Promise.resolve({
        exitCode: 1,
        signal: null,
        stderr: `${'x'.repeat(10_000)}Traceback: boom`,
        timedOut: false,
      }),
    );
    const failure = jobs.analyzeSleep('left', start, end);
    await expect(failure).rejects.toBeInstanceOf(PythonJobError);
    await expect(failure).rejects.toThrow(/exited with code 1: x+Traceback: boom$/);
    const message = await failure.then(
      () => '',
      (error: unknown) => (error instanceof Error ? error.message : ''),
    );
    // Only the last 4 KB of stderr is kept.
    expect(message.length).toBeLessThan(4200);
  });

  test('a timeout throws and says so', async () => {
    const { jobs } = setup(() =>
      Promise.resolve({ exitCode: null, signal: 'SIGTERM', stderr: '', timedOut: true }),
    );
    await expect(jobs.calibrate('left', start, end)).rejects.toThrow('timed out after 600000 ms');
  });

  test('a second run of the same script while one is in flight is skipped', async () => {
    let finish: (execution: PythonExecution) => void = () => undefined;
    let pending = true;
    const { jobs, calls } = setup(() => {
      if (!pending) return ok();
      pending = false;
      return new Promise((resolve) => {
        finish = resolve;
      });
    });
    const first = jobs.analyzeSleep('left', start, end);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(await jobs.analyzeSleep('right', start, end)).toEqual({
      kind: 'skipped',
      reason: 'sleep_detection/analyze_sleep.py is already running',
    });
    finish({ exitCode: 0, signal: null, stderr: '', timedOut: false });
    expect(await first).toEqual({ kind: 'succeeded' });
    expect(calls).toHaveLength(1);
    // A different script is not blocked by the first.
    expect(await jobs.calibrate('left', start, end)).toEqual({ kind: 'succeeded' });
  });

  test('without the venv the job is skipped, as before', async () => {
    const { jobs, calls } = setup(ok, '/nonexistent/venv/bin/python');
    expect(await jobs.analyzeSleep('left', start, end)).toEqual({
      kind: 'skipped',
      reason: '/nonexistent/venv/bin/python not present (biometrics not installed)',
    });
    expect(calls).toEqual([]);
  });
});
