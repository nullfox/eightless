import path from 'node:path';
import { z } from 'zod';

const EnvSchema = z.object({
  /** `local` is a dev machine (no Pod hardware); `prod` is the Pod. */
  ENV: z.enum(['local', 'prod']),
  /** Persistent data root, `/persistent/free-sleep-data/` on the Pod. Relative paths resolve from the cwd. */
  DATA_FOLDER: z.string().min(1),
  /** Development only (P3-7): append raw Franken request/response pairs to this file. */
  FRANKEN_RECORD_FILE: z.string().min(1).optional(),
  /** Opt-in error reporting (P1-9); with none, Sentry never starts. */
  SENTRY_DSN: z.url().optional(),
  /** A cross-origin client allowed to call the API (the old ALLOWED_ORIGIN). */
  ALLOWED_ORIGIN: z.string().min(1).optional(),
  /** Development and tests only (so e2e can run beside `npm run dev`). The Pod never sets it. */
  PORT: z.coerce.number().int().min(1).max(65535).optional(),
});

export type Config = {
  env: 'local' | 'prod';
  dataFolder: string;
  /** 3000 on the Pod: the Python streamer and shell scripts call 127.0.0.1:3000. */
  port: number;
  /** Built SPA, `server/public/`. */
  publicDir: string;
  /** `<data folder>/free-sleep.db`, shared with the Python biometrics writer. */
  databaseFile: string;
  /** `server/drizzle/`, applied at start. */
  migrationsFolder: string;
  frankenRecordFile: string | undefined;
  sentryDsn: string | undefined;
  allowedOrigin: string | undefined;
};

export function loadConfig(env: NodeJS.ProcessEnv, serverDir: string): Config {
  const parsed = EnvSchema.parse(env);
  const dataFolder = path.resolve(parsed.DATA_FOLDER);
  return {
    env: parsed.ENV,
    dataFolder,
    port: parsed.PORT ?? 3000,
    publicDir: path.join(serverDir, 'public'),
    databaseFile: path.join(dataFolder, 'free-sleep.db'),
    migrationsFolder: path.join(serverDir, 'drizzle'),
    frankenRecordFile: parsed.FRANKEN_RECORD_FILE,
    sentryDsn: parsed.SENTRY_DSN,
    allowedOrigin: parsed.ALLOWED_ORIGIN,
  };
}
