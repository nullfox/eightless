import * as Sentry from '@sentry/react';

type SentryOptions = {
  /** From VITE_SENTRY_DSN at build time. */
  dsn: string | undefined;
  /** The user's `sentryLogging.enabled` toggle. */
  enabled: boolean;
  release: string;
  /** Tests only. */
  transport?: NonNullable<Sentry.BrowserOptions['transport']>;
};

// Sentry is opt-in: the SDK starts only with a DSN from the build and the user's toggle on.
export function startSentry(options: SentryOptions): boolean {
  if (options.dsn === undefined || !options.enabled) return false;
  Sentry.init({
    dsn: options.dsn,
    release: options.release,
    dataCollection: { userInfo: false, cookies: false },
    ...(options.transport ? { transport: options.transport } : {}),
  });
  return true;
}
