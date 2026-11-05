// Plays the Pod's Franken process: connects to our dac.sock and answers requests.
import { existsSync, mkdtempSync } from 'node:fs';
import { connect, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { FrameReader } from '../../src/driver/franken/protocol.ts';

/** Short path: Unix socket paths are limited to about 100 characters. */
export function tempSocketPath(): string {
  return path.join(mkdtempSync(path.join(tmpdir(), 'fs-sock-')), 'dac.sock');
}

async function waitForFile(file: string): Promise<void> {
  for (let tries = 0; tries < 400; tries++) {
    if (existsSync(file)) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`${file} never appeared`);
}

export type FakeFranken = { requests: string[]; socket: Socket; closed: Promise<void> };

/** `respond` returns the reply frame, or undefined to stay silent. */
export async function connectFakeFranken(
  socketPath: string,
  respond: (request: string) => string | undefined,
): Promise<FakeFranken> {
  await waitForFile(socketPath);
  const socket = connect(socketPath);
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('error', reject);
  });
  const requests: string[] = [];
  const reader = new FrameReader();
  socket.setEncoding('utf8');
  socket.on('data', (chunk: string) => {
    for (const request of reader.push(chunk)) {
      requests.push(request);
      const reply = respond(request);
      if (reply !== undefined) socket.write(`${reply}\n\n`);
    }
  });
  const closed = new Promise<void>((resolve) => {
    socket.once('close', () => {
      resolve();
    });
  });
  return { requests, socket, closed };
}
