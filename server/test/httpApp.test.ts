import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from 'vitest';
import { createHttpApp } from '../src/http/app.ts';
import { createAppRouter } from '../src/trpc/appRouter.ts';

const serverInfo = { version: '9.9.9', branch: 'test' };
const publicDir = mkdtempSync(path.join(tmpdir(), 'eightless-public-'));
writeFileSync(path.join(publicDir, 'index.html'), '<!doctype html><title>shell</title>');
const app = createHttpApp({ appRouter: createAppRouter({ serverInfo }), publicDir });

test('system.version returns the release over tRPC', async () => {
  const response = await app.request('/trpc/system.version');
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ result: { data: serverInfo } });
});

test('client-side routes load the SPA shell', async () => {
  const response = await app.request('/schedules');
  expect(response.status).toBe(200);
  expect(await response.text()).toContain('<title>shell</title>');
});

test('an unknown procedure is a tRPC 404, not the SPA shell', async () => {
  const response = await app.request('/trpc/system.missing');
  expect(response.status).toBe(404);
});
