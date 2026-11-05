import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import {
  FrankenConnection,
  FrankenConnectionError,
  FrankenTimeoutError,
  type FrankenConnectionOptions,
} from '../../src/driver/franken/connection.ts';
import { createFrankenDriver } from '../../src/driver/franken/frankenDriver.ts';
import { parseStatusResponse } from '../../src/driver/franken/protocol.ts';
import { connectFakeFranken, tempSocketPath } from '../support/fakeFranken.ts';

const STATUS = readFileSync(
  path.resolve(import.meta.dirname, '../fixtures/franken/synthetic/powered-on.txt'),
  'utf8',
).trimEnd();

const open: FrankenConnection[] = [];
const socketPaths = new WeakMap<FrankenConnection, string>();
function socketPathOf(connection: FrankenConnection): string {
  const socketPath = socketPaths.get(connection);
  if (socketPath === undefined) throw new Error('unknown connection');
  return socketPath;
}

function newConnection(overrides: Partial<FrankenConnectionOptions> = {}) {
  const socketPath = tempSocketPath();
  const connection = new FrankenConnection({
    socketPath,
    responseTimeoutMs: 200,
    connectTimeoutMs: 2000,
    maxConnectAttempts: 3,
    recordFile: undefined,
    now: () => 1_000,
    ...overrides,
  });
  open.push(connection);
  socketPaths.set(connection, socketPath);
  return connection;
}

afterEach(async () => {
  await Promise.all(open.splice(0).map((connection) => connection.close()));
});

describe('FrankenConnection', () => {
  test('sends a framed request and resolves with the response frame', async () => {
    const connection = newConnection();
    const response = connection.request('14');
    const franken = await connectFakeFranken(socketPathOf(connection), () => STATUS);
    expect(await response).toBe(STATUS);
    expect(franken.requests).toEqual(['14']);
    expect(connection.connectionState()).toEqual({ kind: 'connected', since: 1_000 });
    expect(connection.reconnectCount()).toBe(0);
  });

  test('keeps one request in flight', async () => {
    const connection = newConnection();
    let inFlight = 0;
    let maxInFlight = 0;
    const replies: ((reply: string) => void)[] = [];
    const first = connection.request('first');
    const second = connection.request('second');
    const franken = await connectFakeFranken(socketPathOf(connection), (request) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      replies.push((reply) => {
        inFlight--;
        franken.socket.write(`${reply}\n\n`);
      });
      setTimeout(() => replies.shift()?.(`re:${request}`), 20);
      return undefined;
    });
    expect(await first).toBe('re:first');
    expect(await second).toBe('re:second');
    expect(maxInFlight).toBe(1);
  });

  test('a response timeout closes the stale socket; the next request waits for a reconnect', async () => {
    const connection = newConnection();
    const silent = connection.request('14');
    const stale = await connectFakeFranken(socketPathOf(connection), () => undefined);
    await expect(silent).rejects.toBeInstanceOf(FrankenTimeoutError);
    await stale.closed;
    expect(connection.connectionState().kind).toBe('connecting');

    const retried = connection.request('14');
    await connectFakeFranken(socketPathOf(connection), () => 'ok = 1');
    expect(await retried).toBe('ok = 1');
    expect(connection.reconnectCount()).toBe(1);
  });

  test('a disconnect mid-message rejects the pending request', async () => {
    const connection = newConnection({ responseTimeoutMs: 2000 });
    const pending = connection.request('14');
    const franken = await connectFakeFranken(socketPathOf(connection), () => undefined);
    await new Promise((resolve) => setTimeout(resolve, 20));
    franken.socket.end('heatLevelL = 1\nheatLe');
    await expect(pending).rejects.toBeInstanceOf(FrankenConnectionError);
    expect(connection.connectionState().kind).toBe('connecting');
  });

  test('gives up after maxConnectAttempts and reports failed', async () => {
    const connection = newConnection({ connectTimeoutMs: 30, maxConnectAttempts: 2 });
    await expect(connection.request('14')).rejects.toThrow('did not connect after 2 attempts');
    expect(connection.connectionState()).toEqual({
      kind: 'failed',
      since: 1_000,
      reason: 'Franken did not connect after 2 attempts',
    });
  });

  test('the recorder writes pairs that the protocol parser reads back (P3-7)', async () => {
    const recordFile = path.join(path.dirname(tempSocketPath()), 'record.jsonl');
    const connection = newConnection({ recordFile });
    const response = connection.request('14');
    await connectFakeFranken(socketPathOf(connection), () => STATUS);
    await response;
    const [line] = readFileSync(recordFile, 'utf8').trimEnd().split('\n');
    const recorded: unknown = JSON.parse(line ?? '');
    expect(recorded).toEqual({ at: 1_000, request: '14', response: STATUS });
    if (
      typeof recorded === 'object' &&
      recorded !== null &&
      'response' in recorded &&
      typeof recorded.response === 'string'
    ) {
      expect(parseStatusResponse(recorded.response).left.targetTemperatureF).toBe(110);
    }
  });
});

describe('FrankenDriver sends what the old server sent', () => {
  test.each([
    [
      'setPower on',
      (driver: ReturnType<typeof createFrankenDriver>) => driver.setPower('left', true),
      '9\n43200',
    ],
    [
      'setPower off',
      (driver: ReturnType<typeof createFrankenDriver>) => driver.setPower('right', false),
      '10\n0',
    ],
    [
      'setTargetTemperature',
      (driver: ReturnType<typeof createFrankenDriver>) => driver.setTargetTemperature('left', 70),
      '11\n-45',
    ],
    [
      'setRemainingSeconds',
      (driver: ReturnType<typeof createFrankenDriver>) => driver.setRemainingSeconds('right', 3600),
      '10\n3600',
    ],
    ['prime', (driver: ReturnType<typeof createFrankenDriver>) => driver.prime(), '13\nempty'],
    [
      'clearAlarm',
      (driver: ReturnType<typeof createFrankenDriver>) => driver.clearAlarm(),
      '16\nempty',
    ],
    [
      'setAlarm',
      (driver: ReturnType<typeof createFrankenDriver>) =>
        driver.setAlarm('right', {
          intensity: 100,
          durationSeconds: 600,
          pattern: 'rise',
          startAt: 1762100000,
        }),
      '6\na462706c186462647519025862706964726973656274741a69078320',
    ],
    [
      'setHubSettings',
      (driver: ReturnType<typeof createFrankenDriver>) =>
        driver.setHubSettings({ ledBrightness: 0 }),
      '8\na1626c6200',
    ],
    [
      'rawCommand',
      (driver: ReturnType<typeof createFrankenDriver>) => driver.rawCommand('HELLO', 'empty'),
      '0\nempty',
    ],
  ])('%s', async (_name, call, wire) => {
    const connection = newConnection();
    const driver = createFrankenDriver(connection);
    const done = call(driver);
    const franken = await connectFakeFranken(socketPathOf(connection), () => 'ok');
    await done;
    expect(franken.requests).toEqual([wire]);
  });

  test('getStatus parses the response', async () => {
    const connection = newConnection();
    const status = createFrankenDriver(connection).getStatus();
    await connectFakeFranken(socketPathOf(connection), () => STATUS);
    expect((await status).right.targetTemperatureF).toBe(55);
  });

  test.each([111, 54, 72.5])(
    'rejects target %s °F before anything is sent',
    async (temperatureF) => {
      const connection = newConnection();
      await expect(
        createFrankenDriver(connection).setTargetTemperature('left', temperatureF),
      ).rejects.toThrow(/integer from 55 to 110/);
    },
  );
});
