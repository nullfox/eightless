// Internal REST v1 contract tests: the exact requests Python and the shell scripts send today,
// and the fields they read from the responses.
import { describe, expect, test } from 'vitest';
import { getApiTokenHash } from '../../src/db/repositories/settings.ts';
import { addSystemSample } from '../../src/db/repositories/systemSamples.ts';
import { hashToken } from '../../src/http/auth.ts';
import { createTestApi } from '../support/api.ts';

const LOOPBACK = '127.0.0.1';
const LAN = '192.168.1.20';
const post = (path: string, body: unknown) =>
  new Request(`http://127.0.0.1:3000${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('Internal REST v1', () => {
  test('GET /api/deviceStatus (get_logger.py, debug.sh) has hubVersion and coverVersion', async () => {
    const body: unknown = await (
      await createTestApi().http(LOOPBACK).request('/api/deviceStatus')
    ).json();
    expect(body).toMatchObject({ hubVersion: 'Pod 4', coverVersion: 'Pod 4' });
  });

  test('GET /api/services (get_logger.py) has sentryLogging.enabled and the job statuses', async () => {
    const body: unknown = await (
      await createTestApi().http(LOOPBACK).request('/api/services')
    ).json();
    expect(body).toMatchObject({
      sentryLogging: { enabled: false },
      biometrics: { enabled: false, jobs: { stream: { status: 'not_started' } } },
    });
  });

  test('POST /api/services with service_health.update_health body', async () => {
    const api = createTestApi();
    const body = {
      biometrics: {
        jobs: {
          stream: { status: 'started', message: '', timestamp: '2026-11-04T10:00:00+00:00' },
        },
      },
    };
    const response = await api.http(LOOPBACK).request(post('/api/services', body));
    expect(response.status).toBe(200);
    const document: unknown = await response.json();
    expect(document).toMatchObject({
      biometrics: { jobs: { stream: { name: 'Biometrics stream', status: 'started' } } },
    });
  });

  test.each(['healthy', 'failed'])(
    'POST /api/services with enable_biometrics.sh body (%s)',
    async (status) => {
      const api = createTestApi();
      const response = await api
        .http(LOOPBACK)
        .request(post('/api/services', { biometrics: { jobs: { installation: { status } } } }));
      expect(response.status).toBe(200);
      const document: unknown = await (await api.http(LOOPBACK).request('/api/services')).json();
      expect(document).toMatchObject({ biometrics: { jobs: { installation: { status } } } });
    },
  );

  test('POST /api/services is loopback only and rejects unknown top-level keys', async () => {
    const api = createTestApi();
    expect(
      (await api.http(LAN).request(post('/api/services', { sentryLogging: { enabled: true } })))
        .status,
    ).toBe(403);
    expect(
      (await api.http(LOOPBACK).request(post('/api/services', { surprise: true }))).status,
    ).toBe(400);
  });

  test('POST /api/metrics/presence with biometric_processor.py body, then GET', async () => {
    const api = createTestApi();
    const response = await api
      .http(LOOPBACK)
      .request(post('/api/metrics/presence', { left: { present: true } }));
    expect(response.status).toBe(200);
    const presence: unknown = await (
      await api.http(LOOPBACK).request('/api/metrics/presence')
    ).json();
    expect(presence).toMatchObject({ left: { present: true }, right: { present: false } });
    expect(presence).toHaveProperty(
      'left.lastUpdatedAt',
      expect.stringMatching(/^\d{4}-\d\d-\d\dT/) as string,
    );
  });

  test('POST /api/metrics/presence needs at least one side', async () => {
    expect(
      (await createTestApi().http(LOOPBACK).request(post('/api/metrics/presence', {}))).status,
    ).toBe(400);
  });

  test('GET /api/serverStatus (debug.sh) keeps the old keys', async () => {
    const body: unknown = await (
      await createTestApi().http(LOOPBACK).request('/api/serverStatus')
    ).json();
    expect(Object.keys(body as object).sort()).toEqual([
      'alarmSchedule',
      'database',
      'express',
      'franken',
      'frankenMonitor',
      'jobs',
      'logger',
      'powerSchedule',
      'primeSchedule',
      'rebootSchedule',
      'systemDate',
      'temperatureSchedule',
    ]);
  });

  test.each([
    ['ok', 200],
    ['degraded', 200],
    ['failed', 503],
  ] as const)('GET /api/health (install.sh) is %s -> %i', async (status, code) => {
    const api = createTestApi({ health: { status, components: [] } });
    expect((await api.http(LOOPBACK).request('/api/health')).status).toBe(code);
  });

  test('GET /api/internal/context returns every field, loopback only', async () => {
    const api = createTestApi();
    await api.monitor.pollOnce();
    const body: unknown = await (await api.http(LOOPBACK).request('/api/internal/context')).json();
    expect(body).toEqual({
      userId: 'user-1',
      version: '3.0.3',
      branch: 'main',
      hubVersion: 'Pod 4',
      coverVersion: 'Pod 4',
      timeZone: 'UTC',
      biometricsEnabled: false,
      sentryEnabled: false,
    });
    expect((await api.http(LAN).request('/api/internal/context')).status).toBe(403);
  });

  test('POST /api/internal/token (fs_token.sh) sets and clears, loopback only', async () => {
    const api = createTestApi();
    expect(
      (
        await api
          .http(LOOPBACK)
          .request(post('/api/internal/token', { token: 'a-long-enough-test-token' }))
      ).status,
    ).toBe(204);
    expect(getApiTokenHash(api.db)).toBe(hashToken('a-long-enough-test-token'));
    expect((await api.http(LAN).request(post('/api/internal/token', { token: null }))).status).toBe(
      403,
    );
    expect(
      (await api.http(LOOPBACK).request(post('/api/internal/token', { token: null }))).status,
    ).toBe(204);
    expect(getApiTokenHash(api.db)).toBeNull();
  });

  test('GET /api/internal/samples returns the samples in range, loopback only', async () => {
    const api = createTestApi();
    for (const at of [1_000, 2_000, 3_000]) {
      addSystemSample(api.db, {
        at,
        reason: 'interval',
        bootId: 'boot-a',
        uptimeSeconds: at,
        memAvailableBytes: 1,
        serverRssBytes: 1,
        load1m: 0,
        diskFreeBytes: 1,
        frankenReconnects: 0,
        statusReadFailures: 0,
        flashWrittenBytes: null,
        flashLifeUsed: null,
        flashPreEol: null,
      });
    }
    const response = await api.http(LOOPBACK).request('/api/internal/samples?from=1500&to=3000');
    const body: unknown = await response.json();
    expect(body).toMatchObject([{ at: 2_000 }, { at: 3_000 }]);
    expect((await api.http(LAN).request('/api/internal/samples?from=0&to=1')).status).toBe(403);
    expect((await api.http(LOOPBACK).request('/api/internal/samples?from=0')).status).toBe(400);
  });
});
