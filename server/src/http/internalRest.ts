// Internal REST v1 (HANDOFF.md 8.2): the small, frozen surface for Python and the shell scripts.
// Request and response shapes match the old server for the callers listed in 2.2. Documented in
// server/INTERNAL_API.md; any change here needs the caller and its contract test changed too.
import { ApiTokenUpdateSchema, SampleRangeSchema, ServiceStatusSchema } from '@free-sleep/shared';
import type { Context } from 'hono';
import { Hono } from 'hono';
import { DateTime } from 'luxon';
import { z } from 'zod';
import { getFeatureFlags, setFeatureFlag } from '../db/repositories/featureFlags.ts';
import { getServiceHealth, setServiceHealth } from '../db/repositories/serviceHealth.ts';
import { getSettings, setApiTokenHash } from '../db/repositories/settings.ts';
import { systemSamplesBetween } from '../db/repositories/systemSamples.ts';
import { composeDeviceStatus } from '../device/deviceStatus.ts';
import { coverModelFromSensorLabel } from '../driver/adapters/podModel.ts';
import { toLegacyServerStatus } from '../system/health.ts';
import type { ApiDeps } from '../trpc/deps.ts';
import { hashToken, isLoopback } from './auth.ts';
import { JOB_NAMES, servicesDocument } from './servicesDocument.ts';

const JobUpdateSchema = z.object({
  status: ServiceStatusSchema.optional(),
  message: z.string().optional(),
  timestamp: z.string().optional(),
  name: z.string().optional(),
  description: z.string().optional(),
});

/** The old ServicesSchema.deepPartial(): strict at the top, nested objects strip unknown keys. */
const ServicesPostSchema = z.strictObject({
  biometrics: z
    .object({
      enabled: z.boolean().optional(),
      jobs: z
        .object(Object.fromEntries(JOB_NAMES.map((name) => [name, JobUpdateSchema.optional()])))
        .optional(),
    })
    .optional(),
  sentryLogging: z.object({ enabled: z.boolean().optional() }).optional(),
});

const PresencePostSchema = z.object({
  left: z.object({ present: z.boolean(), lastUpdatedAt: z.string().optional() }).optional(),
  right: z.object({ present: z.boolean(), lastUpdatedAt: z.string().optional() }).optional(),
});

export function createInternalRest(
  deps: ApiDeps,
  remoteAddress: (context: Context) => string | undefined,
) {
  const api = new Hono();
  const loopbackOnly = (context: Context) =>
    isLoopback(remoteAddress(context))
      ? undefined
      : context.json({ error: { message: 'Loopback only' } }, 403);
  const badRequest = (context: Context, error: z.ZodError) =>
    context.json({ error: 'Invalid request data', details: error.issues }, 400);

  api.get('/deviceStatus', async (context) =>
    context.json(
      composeDeviceStatus(await deps.driver.getStatus(), {
        hubModel: deps.hubModel(),
        serverInfo: deps.serverInfo,
        wifiStrength: deps.wifiStrength(),
        isAlarmVibrating: deps.alarms.isVibrating,
      }),
    ),
  );

  api.get('/services', (context) => context.json(servicesDocument(deps.db)));

  api.post('/services', async (context) => {
    const denied = loopbackOnly(context);
    if (denied) return denied;
    const parsed = ServicesPostSchema.safeParse(await context.req.json());
    if (!parsed.success) return badRequest(context, parsed.error);
    const { biometrics, sentryLogging } = parsed.data;
    if (biometrics?.enabled !== undefined)
      setFeatureFlag(deps.db, 'biometrics', biometrics.enabled);
    for (const [name, update] of Object.entries(biometrics?.jobs ?? {})) {
      if (update === undefined) continue;
      const existing = getServiceHealth(deps.db, name);
      setServiceHealth(deps.db, {
        name,
        status: update.status ?? existing?.status ?? 'not_started',
        message: update.message ?? existing?.message ?? '',
        updatedAt: deps.now(),
      });
    }
    if (sentryLogging?.enabled !== undefined) {
      setFeatureFlag(deps.db, 'sentryLogging', sentryLogging.enabled);
      if (sentryLogging.enabled) deps.sentry.start();
      else await deps.sentry.stop();
    }
    return context.json(servicesDocument(deps.db));
  });

  const presenceDocument = () => {
    const zone = getSettings(deps.db).timeZone;
    const side = (entry: { present: boolean; lastUpdatedAt: number }) => ({
      present: entry.present,
      lastUpdatedAt: DateTime.fromSeconds(entry.lastUpdatedAt, { zone }).toISO({
        suppressMilliseconds: true,
      }),
    });
    const current = deps.presence.get();
    return { left: side(current.left), right: side(current.right) };
  };

  api.get('/metrics/presence', (context) => context.json(presenceDocument()));

  api.post('/metrics/presence', async (context) => {
    const parsed = PresencePostSchema.safeParse(await context.req.json());
    if (!parsed.success) return badRequest(context, parsed.error);
    if (!parsed.data.left && !parsed.data.right) {
      return context.json(
        {
          error: 'At least one side (left or right) must be specified',
          message: 'Please provide "left" and/or "right" with boolean values',
        },
        400,
      );
    }
    if (parsed.data.left) deps.presence.update('left', parsed.data.left.present);
    if (parsed.data.right) deps.presence.update('right', parsed.data.right.present);
    return context.json(presenceDocument());
  });

  api.get('/serverStatus', (context) => context.json(toLegacyServerStatus(deps.health())));

  /** install.sh polls this: 200 for ok or degraded, 503 for failed. */
  api.get('/health', (context) => {
    const health = deps.health();
    return context.json(health, health.status === 'failed' ? 503 : 200);
  });

  /** Everything the Python side used to read from LowDB files and two endpoints (P6-1). */
  api.get('/internal/context', (context) => {
    const denied = loopbackOnly(context);
    if (denied) return denied;
    const settings = getSettings(deps.db);
    const flags = getFeatureFlags(deps.db);
    const latest = deps.monitor.latest();
    return context.json({
      userId: settings.id,
      version: deps.serverInfo.version,
      branch: deps.serverInfo.branch,
      hubVersion: deps.hubModel(),
      coverVersion: latest ? coverModelFromSensorLabel(latest.sensorLabel) : 'Version not found',
      timeZone: settings.timeZone,
      biometricsEnabled: flags.biometrics,
      sentryEnabled: flags.sentryLogging,
    });
  });

  /** scripts/fs_token.sh over SSH: set or clear the API token (D8 recovery). */
  api.post('/internal/token', async (context) => {
    const denied = loopbackOnly(context);
    if (denied) return denied;
    const parsed = ApiTokenUpdateSchema.safeParse(await context.req.json());
    if (!parsed.success) return badRequest(context, parsed.error);
    setApiTokenHash(deps.db, parsed.data.token === null ? null : hashToken(parsed.data.token));
    return context.body(null, 204);
  });

  /** People over SSH: the system samples in [from, to] (epoch seconds), oldest first. */
  api.get('/internal/samples', (context) => {
    const denied = loopbackOnly(context);
    if (denied) return denied;
    const parsed = SampleRangeSchema.safeParse({
      from: Number(context.req.query('from')),
      to: Number(context.req.query('to')),
    });
    if (!parsed.success) return badRequest(context, parsed.error);
    return context.json(systemSamplesBetween(deps.db, parsed.data));
  });

  api.all('/*', (context) => context.json({ error: { message: 'Not Found' } }, 404));
  return api;
}
