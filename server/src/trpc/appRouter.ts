// The app type-checks this router's sources (for AppRouter) with browser settings, and they use
// Node's modules, so they bring Node's types along.
/// <reference types="node" />
import { createAlarmRouter } from './alarm.ts';
import { createAutopilotRouter } from './autopilot.ts';
import type { ApiDeps } from './deps.ts';
import { createDeviceRouter } from './device.ts';
import { createJobsRouter } from './jobs.ts';
import { createMetricsRouter } from './metrics.ts';
import { createSchedulesRouter } from './schedules.ts';
import { createServicesRouter } from './services.ts';
import { createSettingsRouter } from './settings.ts';
import { createSystemRouter } from './system.ts';
import { router } from './trpc.ts';

export function createAppRouter(deps: ApiDeps) {
  return router({
    device: createDeviceRouter(deps),
    settings: createSettingsRouter(deps),
    schedules: createSchedulesRouter(deps),
    alarm: createAlarmRouter(deps),
    metrics: createMetricsRouter(deps),
    jobs: createJobsRouter(deps),
    services: createServicesRouter(deps),
    system: createSystemRouter(deps),
    autopilot: createAutopilotRouter(deps),
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;
