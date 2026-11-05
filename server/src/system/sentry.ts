import * as Sentry from '@sentry/node';

type SentryOptions = {
  /** From the SENTRY_DSN environment variable. */
  dsn: string | undefined;
  /** The user's `sentryLogging.enabled` toggle. */
  enabled: boolean;
  release: string;
  environment: 'local' | 'prod';
  /** Tests only. */
  transport?: NonNullable<Sentry.NodeOptions['transport']>;
};

// Sentry is opt-in: the SDK starts only with a DSN from the environment and the user's toggle on.
// Errors only, with the same restrictive data collection as the old server.
export function startSentry(options: SentryOptions): boolean {
  if (options.dsn === undefined || !options.enabled) return false;
  const denyHeaders = { deny: ['forwarded', '-ip', 'remote-', 'via', '-user'] };
  Sentry.init({
    dsn: options.dsn,
    release: options.release,
    environment: options.environment,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: { request: denyHeaders, response: denyHeaders },
      httpBodies: [],
      urlQueryParams: denyHeaders,
      genAI: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      graphQL: { document: false, variables: false },
    },
    ...(options.transport ? { transport: options.transport } : {}),
  });
  return true;
}

/** Turning the toggle off stops reporting at once. */
export async function stopSentry(): Promise<void> {
  await Sentry.close();
}
