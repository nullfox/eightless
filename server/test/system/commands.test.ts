import { expect, test } from 'vitest';
import { rebootPod, updatePod, type CommandRunner } from '../../src/system/commands.ts';

test('reboot and update run exactly the sudoers-approved argv (P5-10)', async () => {
  const calls: (readonly string[])[] = [];
  const run: CommandRunner = (file, args) => {
    calls.push([file, ...args]);
    return Promise.resolve();
  };
  await rebootPod(run);
  await updatePod(run);
  expect(calls).toEqual([
    ['sudo', '/sbin/reboot'],
    ['sudo', '/bin/systemctl', 'start', 'free-sleep-update.service', '--no-block'],
  ]);
});
