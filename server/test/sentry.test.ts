import { createTransport } from '@sentry/core';
import * as Sentry from '@sentry/node';
import { afterAll, describe, expect, test } from 'vitest';
import { startSentry } from '../src/system/sentry.ts';

const DSN = 'https://public@sentry.invalid/1';

// Records every envelope the SDK tries to send instead of making a network call.
function recordingTransport() {
  const requests: string[] = [];
  const transport = (options: Parameters<typeof createTransport>[0]) =>
    createTransport(options, (request) => {
      requests.push(
        typeof request.body === 'string' ? request.body : new TextDecoder().decode(request.body),
      );
      return Promise.resolve({ statusCode: 200 });
    });
  return { requests, transport };
}

async function captureAndFlush() {
  Sentry.captureException(new Error('test error'));
  await Sentry.flush(1000);
}

afterAll(async () => {
  await Sentry.close();
});

// The disabled cases run first: once the SDK starts it stays started for this file.
describe('startSentry', () => {
  test.each([
    { dsn: undefined, enabled: true, case: 'no DSN' },
    { dsn: DSN, enabled: false, case: 'toggle off' },
  ])('$case: the SDK is not started and nothing is sent', async ({ dsn, enabled }) => {
    const { requests, transport } = recordingTransport();
    expect(startSentry({ dsn, enabled, release: 'test', environment: 'local', transport })).toBe(
      false,
    );
    await captureAndFlush();
    expect(requests).toEqual([]);
  });

  test('DSN and toggle on: errors are sent (proves the check above can see a send)', async () => {
    const { requests, transport } = recordingTransport();
    expect(
      startSentry({ dsn: DSN, enabled: true, release: 'test', environment: 'local', transport }),
    ).toBe(true);
    await captureAndFlush();
    expect(requests.some((body) => body.includes('test error'))).toBe(true);
  });
});
