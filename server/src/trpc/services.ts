import { ServicesUpdateSchema } from '@free-sleep/shared';
import { setFeatureFlag } from '../db/repositories/featureFlags.ts';
import { setServiceHealth } from '../db/repositories/serviceHealth.ts';
import { servicesDocument } from '../http/servicesDocument.ts';
import type { ApiDeps } from './deps.ts';
import { protectedProcedure, publicProcedure, router } from './trpc.ts';

export function createServicesRouter(deps: ApiDeps) {
  return router({
    get: publicProcedure.query(() => servicesDocument(deps.db)),

    /** Feature flags only; job statuses come from Python and the scripts. */
    update: protectedProcedure.input(ServicesUpdateSchema).mutation(async ({ input }) => {
      if (input.biometrics) setFeatureFlag(deps.db, 'biometrics', input.biometrics.enabled);
      if (input.sentryLogging) {
        setFeatureFlag(deps.db, 'sentryLogging', input.sentryLogging.enabled);
        if (input.sentryLogging.enabled) deps.sentry.start();
        else await deps.sentry.stop();
      }
      deps.scheduler?.markEdited();
      return servicesDocument(deps.db);
    }),

    /** Runs scripts/enable_biometrics.sh (sudoers) in the background; it reports progress itself. */
    enableBiometrics: protectedProcedure.mutation(() => {
      setServiceHealth(deps.db, {
        name: 'installation',
        status: 'started',
        message: '',
        updatedAt: deps.now(),
      });
      deps.commands.startBiometricsInstall();
      return servicesDocument(deps.db);
    }),
  });
}
