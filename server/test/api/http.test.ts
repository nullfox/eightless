import { describe, expect, test } from 'vitest';
import { setApiTokenHash } from '../../src/db/repositories/settings.ts';
import { FrankenConnectionError } from '../../src/driver/franken/connection.ts';
import { hashToken } from '../../src/http/auth.ts';
import { createTestApi } from '../support/api.ts';

const TOKEN = 'a-long-enough-test-token';
const primeRequest = (headers: Record<string, string> = {}) =>
  new Request('http://pod.local/trpc/device.prime', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
  });

describe('auth matrix (P5-7)', () => {
  test('no token set: writes are open on the LAN', async () => {
    const api = createTestApi();
    expect((await api.http().request(primeRequest())).status).toBe(200);
  });

  test.each([
    ['missing header', {}, 401],
    ['wrong token', { authorization: 'Bearer wrong-token-value-here' }, 401],
    ['not a bearer', { authorization: TOKEN }, 401],
    ['correct token', { authorization: `Bearer ${TOKEN}` }, 200],
  ])('token set, %s -> %i', async (_name, headers, status) => {
    const api = createTestApi();
    setApiTokenHash(api.db, hashToken(TOKEN));
    expect((await api.http().request(primeRequest(headers))).status).toBe(status);
  });

  test.each(['127.0.0.1', '::1', '::ffff:127.0.0.1'])(
    'loopback %s is always allowed',
    async (remote) => {
      const api = createTestApi();
      setApiTokenHash(api.db, hashToken(TOKEN));
      expect((await api.http(remote).request(primeRequest())).status).toBe(200);
    },
  );

  test('reads stay open with a token set', async () => {
    const api = createTestApi();
    setApiTokenHash(api.db, hashToken(TOKEN));
    expect((await api.http().request('/trpc/device.status')).status).toBe(200);
  });
});

describe('HTTP errors (P5-1)', () => {
  test('a Franken connection failure is 503', async () => {
    const api = createTestApi();
    api.driver.failNext(new FrankenConnectionError('Franken did not connect'));
    expect((await api.http().request('/trpc/device.status')).status).toBe(503);
  });

  test('an unexpected failure is 500 with no stack in the body', async () => {
    const api = createTestApi();
    api.driver.failNext(new Error('secret internals'));
    const response = await api.http().request('/trpc/device.status');
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain('at ');
  });

  test('unknown /api paths are a JSON 404', async () => {
    const response = await createTestApi().http().request('/api/nope');
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: { message: 'Not Found' } });
  });
});
